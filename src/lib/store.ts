"use client";

import { create } from "zustand";
import type { Job, JobFilters, MatchResult } from "@core/types.ts";
import { EMPTY_FILTERS } from "@core/types.ts";
import { computeMatches, learnFrom } from "@core/matching.ts";
import { buildNotifications, deadlineNotifications, runIngest } from "@core/pipeline.ts";
import { sampleJobs } from "@core/samples.ts";
import { parseQuery, termHit } from "@core/nlq.ts";
import type { ReconcileReport } from "@core/dedupe.ts";
import {
  EMPTY_USER_DATA, supabase, uid, type AppNotification, type Application, type AppStatus, type Repo,
  type SliceKey, type UserData,
} from "./repo";

export interface Toast { id: number; text: string; kind: "info" | "error" | "success" }

interface State extends UserData {
  ready: boolean;
  repo: Repo | null;
  userEmail?: string;
  jobs: Job[];
  matches: Record<string, MatchResult>;
  filters: JobFilters;
  understood: string[];
  selectedJobId?: string;
  openJobId?: string;
  searching: boolean;
  lastReport?: ReconcileReport & { via: "backend" | "browser" };
  toasts: Toast[];
  filtersOpen: boolean;

  init: (repo: Repo, email?: string) => Promise<void>;
  reset: () => void;
  update: <K extends SliceKey>(key: K, value: UserData[K] | ((prev: UserData[K]) => UserData[K])) => void;
  recompute: () => void;
  setFilters: (patch: Partial<JobFilters>) => void;
  resetFilters: () => void;
  applyQuery: (text: string) => void;
  select: (id?: string) => void;
  open: (id?: string) => void;
  toggleSave: (job: Job) => void;
  hide: (job: Job, notInterested?: boolean) => void;
  unhide: (jobId: string) => void;
  setApplicationStatus: (job: Job, status: AppStatus) => void;
  patchApplication: (id: string, patch: Partial<Application>) => void;
  removeApplication: (id: string) => void;
  notify: (items: Omit<AppNotification, "id" | "createdAt">[]) => void;
  runSearch: (opts?: { silent?: boolean }) => Promise<void>;
  toast: (text: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
  setFiltersOpen: (v: boolean) => void;
}

const timers: Partial<Record<SliceKey, ReturnType<typeof setTimeout>>> = {};
let recomputeTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 1;

const FREQ_MS = { "6h": 6 * 36e5, daily: 24 * 36e5, weekly: 7 * 24 * 36e5, manual: Infinity };

export const useStore = create<State>((set, get) => ({
  ...EMPTY_USER_DATA,
  ready: false, repo: null, jobs: [], matches: {}, filters: EMPTY_FILTERS, understood: [],
  searching: false, toasts: [], filtersOpen: false,

  init: async (repo, email) => {
    const [data, jobs] = await Promise.all([repo.load(), repo.loadJobs()]);
    const withSamples = data.settings.showSamples ? [...jobs.filter((j) => !j.isSample), ...sampleJobs()] : jobs.filter((j) => !j.isSample);
    set({ ...data, repo, userEmail: email, jobs: withSamples, ready: true });
    get().recompute();
    const due = Date.now() - new Date(data.settings.lastSearchAt ?? 0).getTime() > FREQ_MS[data.settings.frequency];
    if (data.settings.onboarded && (due || !jobs.length) && data.settings.frequency !== "manual") void get().runSearch({ silent: true });
  },

  reset: () => set({ ...EMPTY_USER_DATA, ready: false, repo: null, jobs: [], matches: {}, userEmail: undefined, openJobId: undefined, selectedJobId: undefined }),

  update: (key, value) => {
    const prev = get()[key] as UserData[typeof key];
    const next = typeof value === "function" ? (value as (p: typeof prev) => typeof prev)(prev) : value;
    set({ [key]: next } as Partial<State>);
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      get().repo?.save(key, get()[key] as UserData[typeof key]).catch((e) => get().toast(`Speichern fehlgeschlagen: ${e?.message ?? e}`, "error"));
    }, 500);
    if (key === "profile" || key === "prefs" || key === "weights" || key === "learned") {
      clearTimeout(recomputeTimer);
      recomputeTimer = setTimeout(() => get().recompute(), 250);
    }
    if (key === "settings") {
      const s = next as UserData["settings"], had = get().jobs.some((j) => j.isSample);
      if (s.showSamples !== had) { set({ jobs: s.showSamples ? [...get().jobs, ...sampleJobs()] : get().jobs.filter((j) => !j.isSample) }); get().recompute(); }
    }
  },

  recompute: () => {
    const { jobs, profile, prefs, weights, learned } = get();
    set({ matches: computeMatches(jobs, profile, prefs, weights, learned) });
  },

  setFilters: (patch) => set({ filters: { ...get().filters, ...patch } }),
  resetFilters: () => set({ filters: EMPTY_FILTERS, understood: [] }),

  applyQuery: (text) => {
    const q = text.trim();
    if (!q) { get().resetFilters(); return; }
    const active = get().jobs.filter((j) => j.status === "active");
    const parsed = parseQuery(q, { companies: active.map((j) => j.company) });
    // Stichwörter, die in keiner geladenen Stelle vorkommen, werden nicht erzwungen, aber ausgewiesen.
    const terms = parsed.filters.terms ?? [];
    const found = terms.filter((t) => active.some((j) => termHit(j, t))), missing = terms.filter((t) => !found.includes(t));
    const filters = { ...parsed.filters, terms: found.length ? found : undefined };
    const understood = [...parsed.understood];
    if (found.length) understood.push(`Stichwörter: ${found.join(", ")}`);
    if (missing.length) understood.push(`In keiner Stelle gefunden, ignoriert: ${missing.join(", ")}`);
    set({ filters, understood: understood.length ? understood : ["Keine Kriterien erkannt – alle Stellen"] });
    get().update("history", (h) => [{ id: uid(), query: q, understood: parsed.understood, count: 0, createdAt: new Date().toISOString() }, ...h].slice(0, 50));
  },

  select: (id) => set({ selectedJobId: id }),
  open: (id) => {
    set({ openJobId: id, selectedJobId: id ?? get().selectedJobId });
    if (id) get().update("interactions", (m) => ({ ...m, [id]: { ...m[id], viewedAt: new Date().toISOString() } }));
  },

  toggleSave: (job) => {
    const was = !!get().interactions[job.id]?.saved;
    get().update("interactions", (m) => ({ ...m, [job.id]: { ...m[job.id], saved: was ? undefined : new Date().toISOString() } }));
    get().update("learned", (l) => learnFrom(l, job, was ? "unsave" : "save"));
    if (!was && !get().applications.some((a) => a.jobId === job.id)) get().setApplicationStatus(job, "saved");
    get().toast(was ? "Aus gespeicherten Jobs entfernt" : "Job gespeichert", "success");
  },

  hide: (job, notInterested) => {
    const now = new Date().toISOString();
    get().update("interactions", (m) => ({ ...m, [job.id]: { ...m[job.id], hidden: now, notInterested: notInterested ? now : m[job.id]?.notInterested } }));
    get().update("learned", (l) => learnFrom(l, job, notInterested ? "notInterested" : "hide"));
    if (get().openJobId === job.id) set({ openJobId: undefined });
    get().toast(notInterested ? "Als uninteressant markiert" : "Job ausgeblendet");
  },

  unhide: (jobId) => get().update("interactions", (m) => ({ ...m, [jobId]: { ...m[jobId], hidden: undefined, notInterested: undefined } })),

  setApplicationStatus: (job, status) => {
    const now = new Date().toISOString();
    const existing = get().applications.find((a) => a.jobId === job.id);
    if (existing) get().patchApplication(existing.id, { status, appliedAt: status === "applied" && !existing.appliedAt ? now.slice(0, 10) : existing.appliedAt });
    else {
      get().update("applications", (list) => [{ id: uid(), jobId: job.id, job: { title: job.title, company: job.company, location: job.location, url: job.sources[0]?.url }, status, createdAt: now, updatedAt: now, appliedAt: status === "applied" ? now.slice(0, 10) : undefined }, ...list]);
      if (status === "applied") get().update("learned", (l) => learnFrom(l, job, "apply"));
    }
  },
  patchApplication: (id, patch) => get().update("applications", (list) => list.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a))),
  removeApplication: (id) => get().update("applications", (list) => list.filter((a) => a.id !== id)),

  notify: (items) => {
    if (!items.length) return;
    const now = new Date().toISOString();
    const existing = new Set(get().notifications.map((n) => `${n.type}:${n.jobId}`));
    const fresh = items.filter((i) => !existing.has(`${i.type}:${i.jobId}`)).map((i) => ({ ...i, id: uid(), createdAt: now }));
    if (!fresh.length) return;
    get().update("notifications", (list) => [...fresh, ...list].slice(0, 200));
    if (get().settings.pushNotifications && typeof Notification !== "undefined" && Notification.permission === "granted") {
      for (const n of fresh.slice(0, 3)) new Notification(n.title, { body: n.body });
    }
  },

  runSearch: async (opts) => {
    if (get().searching) return;
    set({ searching: true });
    const { repo, settings, jobs: before } = get();
    const knownIds = new Set(before.map((j) => j.id));
    try {
      let jobs: Job[] | undefined, report: State["lastReport"], sources = settings.sourceResults;
      if (repo?.mode === "supabase" && supabase) {
        const { data, error } = await supabase.functions.invoke("ingest", { body: {} });
        if (!error && data?.report) {
          jobs = await repo.loadJobs();
          report = { ...data.report, via: "backend" };
          sources = data.sources ?? sources;
        }
      }
      if (!jobs) {
        // Rückfallebene: öffentliche, CORS-fähige Quellen direkt im Browser abfragen.
        const res = await runIngest(before.filter((j) => !j.isSample), { config: settings.sources, fetch: window.fetch.bind(window), browser: true });
        jobs = res.jobs; report = { ...res.report, via: "browser" }; sources = res.sources;
        repo?.cacheJobs(jobs);
      }
      const real = jobs.filter((j) => !j.isSample);
      set({ jobs: settings.showSamples ? [...real, ...sampleJobs()] : real, lastReport: report });
      get().update("settings", (s) => ({ ...s, lastSearchAt: new Date().toISOString(), sourceResults: sources }));
      get().recompute();
      const { matches, prefs, profile, interactions } = get();
      const fresh = real.filter((j) => !knownIds.has(j.id) && j.status === "active");
      const drafts = knownIds.size ? buildNotifications(fresh, matches, prefs, profile, settings.rules) : [];
      if (settings.rules.deadlines) drafts.push(...deadlineNotifications(real.filter((j) => interactions[j.id]?.saved)));
      get().notify(drafts);
      const failed = sources.filter((s) => s.status === "error");
      if (!opts?.silent || fresh.length) get().toast(`${fresh.length} neue Stellen, ${real.filter((j) => j.status === "active").length} aktiv${failed.length ? ` · ${failed.length} Quelle(n) nicht erreichbar` : ""}`, failed.length ? "info" : "success");
    } catch (e) {
      get().toast(`Jobsuche fehlgeschlagen: ${e instanceof Error ? e.message : e}`, "error");
    } finally {
      set({ searching: false });
    }
  },

  toast: (text, kind = "info") => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 7000 : 3200);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setFiltersOpen: (v) => set({ filtersOpen: v }),
}));
