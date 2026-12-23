// Datenhaltung. Zwei Implementierungen derselben Schnittstelle:
//  - SupabaseRepo: produktiv (Postgres + Row Level Security + privater Storage-Bucket)
//  - LocalRepo:    lokaler Entwicklungsmodus ohne Backend (localStorage dieses Browsers)

import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";
import type { Job, JobFilters, LearnedPreferences, MatchWeights, Preferences, Profile } from "@core/types.ts";
import { DEFAULT_PREFERENCES, DEFAULT_WEIGHTS, EMPTY_LEARNED, EMPTY_PROFILE } from "@core/types.ts";
import type { ParsedCv } from "@core/cvparse.ts";
import { DEFAULT_RULES, type NotificationRules } from "@core/pipeline.ts";
import { DEFAULT_SOURCE_CONFIG, type SourceConfig, type SourceRunResult } from "@core/sources.ts";

// Nur der Ursprung zählt: ein versehentlich mitkopierter Pfad wie "/rest/v1/" wird entfernt.
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/^(https?:\/\/[^/]+).*$/, "$1");
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
export const GOOGLE_LOGIN = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true";
export const ALLOW_SIGNUP = process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "true";
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const HAS_BACKEND = !!SUPABASE_URL && !!SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null = HAS_BACKEND
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

export type AppStatus =
  | "interesting" | "saved" | "preparing" | "applied" | "waiting" | "interview"
  | "second" | "offer" | "rejected" | "closed";

export const APP_STATUSES: { id: AppStatus; label: string }[] = [
  { id: "interesting", label: "Interessant" }, { id: "saved", label: "Gemerkt" },
  { id: "preparing", label: "Bewerbung vorbereiten" }, { id: "applied", label: "Beworben" },
  { id: "waiting", label: "Rückmeldung ausstehend" }, { id: "interview", label: "Vorstellungsgespräch" },
  { id: "second", label: "Zweites Gespräch" }, { id: "offer", label: "Angebot erhalten" },
  { id: "rejected", label: "Abgelehnt" }, { id: "closed", label: "Abgeschlossen" },
];

export interface Application {
  id: string; jobId: string;
  /** Momentaufnahme, damit die Bewerbung erhalten bleibt, wenn die Anzeige verschwindet. */
  job: Pick<Job, "title" | "company" | "location"> & { url?: string };
  status: AppStatus; createdAt: string; updatedAt: string;
  appliedAt?: string; contact?: string; notes?: string; interviewNotes?: string; nextSteps?: string;
  reminderAt?: string; salaryExpectation?: string; documents?: string; coverLetter?: string;
}

export interface Interaction { saved?: string; hidden?: string; notInterested?: string; viewedAt?: string }
export interface CvVersion { id: string; name: string; focus: string; documentId?: string; text: string; parsed: ParsedCv; createdAt: string; active: boolean }
export type DocKind = "cv" | "reference" | "diploma" | "certificate" | "letter" | "other";
export interface DocMeta { id: string; kind: DocKind; fileName: string; mime: string; size: number; storagePath?: string; text: string; createdAt: string }
export interface AppNotification { id: string; type: string; title: string; body: string; jobId?: string; createdAt: string; readAt?: string }
export interface SearchAgent { id: string; name: string; filters: JobFilters; query?: string; createdAt: string; lastRunAt?: string; lastCount?: number }
export interface HistoryEntry { id: string; query: string; understood: string[]; count: number; createdAt: string }

export interface Settings {
  language: "de" | "en" | "fr" | "it";
  theme: "light" | "dark" | "system";
  frequency: "6h" | "daily" | "weekly" | "manual";
  rules: NotificationRules;
  emailNotifications: boolean;
  pushNotifications: boolean;
  sources: SourceConfig;
  showSamples: boolean;
  /** Ausdrückliche Zustimmung, Profil-/CV-Inhalte an den konfigurierten KI-Dienst zu senden. */
  aiConsent: boolean;
  lastSearchAt?: string;
  sourceResults: SourceRunResult[];
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: "de", theme: "system", frequency: "daily", rules: DEFAULT_RULES, emailNotifications: false,
  pushNotifications: false, sources: DEFAULT_SOURCE_CONFIG, showSamples: false, aiConsent: false,
  sourceResults: [], onboarded: false,
};

export interface UserData {
  profile: Profile; prefs: Preferences; weights: MatchWeights; learned: LearnedPreferences;
  cvs: CvVersion[]; documents: DocMeta[]; interactions: Record<string, Interaction>;
  applications: Application[]; notifications: AppNotification[]; agents: SearchAgent[];
  history: HistoryEntry[]; settings: Settings;
}

export const EMPTY_USER_DATA: UserData = {
  profile: EMPTY_PROFILE, prefs: DEFAULT_PREFERENCES, weights: DEFAULT_WEIGHTS, learned: EMPTY_LEARNED,
  cvs: [], documents: [], interactions: {}, applications: [], notifications: [], agents: [], history: [],
  settings: DEFAULT_SETTINGS,
};

export type SliceKey = keyof UserData;

export interface Repo {
  mode: "supabase" | "local";
  load(): Promise<UserData>;
  save<K extends SliceKey>(key: K, value: UserData[K]): Promise<void>;
  loadJobs(): Promise<Job[]>;
  cacheJobs(jobs: Job[]): void;
  uploadFile(docId: string, file: File): Promise<string | undefined>;
  fileUrl(path: string): Promise<string | undefined>;
  deleteFile(path: string): Promise<void>;
  deleteEverything(): Promise<void>;
}

const LS = "ajd:";
const lsGet = <T,>(k: string, fallback: T): T => {
  try { const v = localStorage.getItem(LS + k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const lsSet = (k: string, v: unknown) => {
  try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* Speicher voll: Jobs-Cache ist entbehrlich */ }
};

function withDefaults(d: Partial<UserData>): UserData {
  return {
    ...EMPTY_USER_DATA, ...d,
    profile: { ...EMPTY_PROFILE, ...d.profile },
    prefs: { ...DEFAULT_PREFERENCES, ...d.prefs, importance: { ...DEFAULT_PREFERENCES.importance, ...d.prefs?.importance } },
    weights: { ...DEFAULT_WEIGHTS, ...d.weights },
    learned: { ...EMPTY_LEARNED, ...d.learned },
    settings: { ...DEFAULT_SETTINGS, ...d.settings, rules: { ...DEFAULT_RULES, ...d.settings?.rules }, sources: { ...DEFAULT_SOURCE_CONFIG, ...d.settings?.sources, enabled: { ...DEFAULT_SOURCE_CONFIG.enabled, ...d.settings?.sources?.enabled }, secrets: undefined } },
  };
}

const slim = (jobs: Job[]) => jobs.map((j) => ({ ...j, description: j.description.slice(0, 9000) }));

export class LocalRepo implements Repo {
  mode = "local" as const;
  async load() {
    const d: Partial<UserData> = {};
    for (const k of Object.keys(EMPTY_USER_DATA) as SliceKey[]) (d as Record<string, unknown>)[k] = lsGet(k, EMPTY_USER_DATA[k]);
    return withDefaults(d);
  }
  async save<K extends SliceKey>(key: K, value: UserData[K]) { lsSet(key, value); }
  async loadJobs() { return lsGet<Job[]>("jobs", []); }
  cacheJobs(jobs: Job[]) { lsSet("jobs", slim(jobs)); }
  async uploadFile() { return undefined; }
  async fileUrl() { return undefined; }
  async deleteFile() {}
  async deleteEverything() { Object.keys(localStorage).filter((k) => k.startsWith(LS)).forEach((k) => localStorage.removeItem(k)); }
}

/** Zeilenbasierte Slices: jede Zeile = { id, user_id, data } plus wenige typisierte Spalten. */
const ROW_TABLES = {
  cvs: "cv_versions", documents: "documents", applications: "applications",
  notifications: "notifications", agents: "search_agents", history: "search_history",
} as const;

export class SupabaseRepo implements Repo {
  mode = "supabase" as const;
  constructor(private sb: SupabaseClient, private userId: string) {}

  private async rows<T>(table: string): Promise<T[]> {
    const { data, error } = await this.sb.from(table).select("data").eq("user_id", this.userId).order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => r.data as T);
  }

  async load(): Promise<UserData> {
    const single = async (table: string) => (await this.sb.from(table).select("*").eq("user_id", this.userId).maybeSingle()).data;
    const [p, pr, st, inter, cvs, documents, applications, notifications, agents, history] = await Promise.all([
      single("profiles"), single("preferences"), single("user_settings"),
      this.sb.from("job_interactions").select("job_id,data").eq("user_id", this.userId),
      this.rows<CvVersion>("cv_versions"), this.rows<DocMeta>("documents"), this.rows<Application>("applications"),
      this.rows<AppNotification>("notifications"), this.rows<SearchAgent>("search_agents"), this.rows<HistoryEntry>("search_history"),
    ]);
    const interactions: Record<string, Interaction> = {};
    for (const r of inter.data ?? []) interactions[r.job_id] = r.data as Interaction;
    return withDefaults({
      profile: p?.data, prefs: pr?.data, weights: pr?.weights, learned: pr?.learned, settings: st?.data,
      interactions, cvs, documents, applications, notifications, agents, history,
    });
  }

  private prefCache: { prefs?: Preferences; weights?: MatchWeights; learned?: LearnedPreferences } = {};

  async save<K extends SliceKey>(key: K, value: UserData[K]): Promise<void> {
    const uid = this.userId, now = new Date().toISOString();
    const check = ({ error }: { error: unknown }) => { if (error) throw error; };
    if (key === "profile") {
      const p = value as Profile;
      check(await this.sb.from("profiles").upsert({ user_id: uid, full_name: p.name, city: p.city, postal_code: p.postalCode, lat: p.lat ?? null, lng: p.lng ?? null, data: p, updated_at: now }));
      check(await this.sb.from("user_skills").delete().eq("user_id", uid));
      const skills = [...p.skills.map((name) => ({ name, category: "skill" })), ...p.software.map((name) => ({ name, category: "software" })), ...p.softSkills.map((name) => ({ name, category: "soft" }))];
      const seen = new Set<string>();
      const rows = skills.filter((s) => s.name && !seen.has(s.name.toLowerCase()) && seen.add(s.name.toLowerCase())).map((s) => ({ user_id: uid, ...s }));
      if (rows.length) check(await this.sb.from("user_skills").insert(rows));
    } else if (key === "prefs" || key === "weights" || key === "learned") {
      (this.prefCache as Record<string, unknown>)[key] = value;
      const patch: Record<string, unknown> = { user_id: uid, updated_at: now };
      if (key === "prefs") patch.data = value; else patch[key] = value;
      check(await this.sb.from("preferences").upsert(patch));
    } else if (key === "settings") {
      check(await this.sb.from("user_settings").upsert({ user_id: uid, data: value, updated_at: now }));
    } else if (key === "interactions") {
      const map = value as Record<string, Interaction>;
      const rows = Object.entries(map).map(([job_id, data]) => ({ user_id: uid, job_id, saved: !!data.saved, hidden: !!(data.hidden || data.notInterested), data, updated_at: now }));
      if (rows.length) check(await this.sb.from("job_interactions").upsert(rows));
    } else {
      const table = ROW_TABLES[key as keyof typeof ROW_TABLES];
      const list = value as { id: string; createdAt?: string }[];
      const extra = (r: Record<string, unknown>) => key === "applications" ? { job_id: r.jobId, status: r.status } : key === "notifications" ? { type: r.type, read_at: r.readAt ?? null } : key === "documents" ? { kind: r.kind, file_name: r.fileName, storage_path: r.storagePath ?? null } : {};
      if (list.length) check(await this.sb.from(table).upsert(list.map((r) => ({ id: r.id, user_id: uid, data: r, created_at: r.createdAt ?? now, ...extra(r as unknown as Record<string, unknown>) }))));
      const ids = list.map((r) => r.id);
      const del = this.sb.from(table).delete().eq("user_id", uid);
      check(await (ids.length ? del.not("id", "in", `(${ids.map((i) => `"${i}"`).join(",")})`) : del));
    }
  }

  async loadJobs(): Promise<Job[]> {
    const { data, error } = await this.sb.from("jobs").select("data").in("status", ["active", "expired"]).limit(5000);
    if (error || !data?.length) return lsGet<Job[]>(`jobs:${this.userId}`, []);
    return data.map((r) => r.data as Job);
  }
  cacheJobs(jobs: Job[]) { lsSet(`jobs:${this.userId}`, slim(jobs)); }

  async uploadFile(docId: string, file: File) {
    const path = `${this.userId}/${docId}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const { error } = await this.sb.storage.from("documents").upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw error;
    return path;
  }
  async fileUrl(path: string) {
    const { data } = await this.sb.storage.from("documents").createSignedUrl(path, 120);
    return data?.signedUrl;
  }
  async deleteFile(path: string) { await this.sb.storage.from("documents").remove([path]); }

  async deleteEverything() {
    // Konto, Daten und Dateien werden serverseitig (Service Role) gelöscht.
    const { error } = await this.sb.functions.invoke("account", { body: { action: "delete" } });
    if (error) throw new Error("Die Kontolöschung benötigt die Edge Function «account». Details: " + error.message);
    Object.keys(localStorage).filter((k) => k.startsWith(LS)).forEach((k) => localStorage.removeItem(k));
  }
}

export function makeRepo(session: Session | null): Repo | null {
  if (supabase && session) return new SupabaseRepo(supabase, session.user.id);
  if (!HAS_BACKEND && DEMO_MODE) return new LocalRepo();
  return null;
}

export const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
