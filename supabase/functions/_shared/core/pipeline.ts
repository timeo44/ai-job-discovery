// Ingest-Pipeline: Quellen abfragen → normalisieren → Dubletten zusammenführen →
// mit dem Bestand abgleichen. Läuft identisch im Browser (lokaler Modus, nur
// CORS-fähige Quellen) und in der Edge Function `ingest` (alle Quellen).

import type { Job, MatchResult, Preferences, Profile } from "./types.ts";
import { normalizeJob } from "./normalize.ts";
import { reconcile, type ReconcileReport } from "./dedupe.ts";
import { fetchAllSources, type FetchContext, type SourceRunResult } from "./sources.ts";
import { normCompany } from "./normalize.ts";

export interface IngestResult { jobs: Job[]; report: ReconcileReport; sources: SourceRunResult[]; ranAt: string }

export async function runIngest(existing: Job[], ctx: FetchContext, now = new Date().toISOString()): Promise<IngestResult> {
  const { raw, results } = await fetchAllSources(ctx, now);
  const fresh = raw.map((r) => normalizeJob(r, now));
  const okIds = results.filter((r) => r.status === "ok").map((r) => r.id);
  // Beispieldaten sind keine Quelle und bleiben vom Abgleich unberührt.
  const samples = existing.filter((j) => j.isSample);
  const { jobs, report } = reconcile(existing.filter((j) => !j.isSample), fresh, okIds, now);
  return { jobs: [...jobs, ...samples], report, sources: results, ranAt: now };
}

export interface NotificationRules {
  minScore90: boolean;
  wishCompanies: boolean;
  nearby: boolean;
  salaryFit: boolean;
  deadlines: boolean;
}

export const DEFAULT_RULES: NotificationRules = { minScore90: true, wishCompanies: true, nearby: false, salaryFit: false, deadlines: true };

export interface NotificationDraft { type: string; title: string; body: string; jobId?: string }

/** Leitet Benachrichtigungen für neu gefundene Stellen ab. */
export function buildNotifications(newJobs: Job[], matches: Record<string, MatchResult>, prefs: Preferences, _profile: Profile, rules: NotificationRules): NotificationDraft[] {
  const out: NotificationDraft[] = [];
  for (const j of newJobs) {
    const m = matches[j.id];
    if (!m || m.excluded) continue;
    if (rules.minScore90 && m.score >= 90) out.push({ type: "match90", title: `${m.score} % Match: ${j.title}`, body: `${j.company} · ${j.location}`, jobId: j.id });
    else if (rules.wishCompanies && prefs.companies.some((c) => c.trim() && normCompany(j.company).includes(normCompany(c)))) out.push({ type: "wishCompany", title: `Neue Stelle bei ${j.company}`, body: `${j.title} · ${m.score} % Match`, jobId: j.id });
    else if (rules.nearby && m.commuteMinutes !== undefined && m.commuteMinutes <= 20 && m.score >= 65) out.push({ type: "nearby", title: `In deiner Nähe: ${j.title}`, body: `${j.company} · ca. ${m.commuteMinutes} Min.`, jobId: j.id });
    else if (rules.salaryFit && prefs.salaryMin && j.salaryCurrency === "CHF" && (j.salaryMax ?? j.salaryMin ?? 0) * (j.salaryPeriod === "month" ? 13 : 1) >= prefs.salaryMin && m.score >= 65) out.push({ type: "salary", title: `Passt zu deinem Gehalt: ${j.title}`, body: `${j.company} · ${m.score} % Match`, jobId: j.id });
  }
  return out;
}

/** Erinnerungen an bald ablaufende Bewerbungsfristen (≤ 5 Tage) für gemerkte Stellen. */
export function deadlineNotifications(jobs: Job[], now = new Date()): NotificationDraft[] {
  const out: NotificationDraft[] = [];
  for (const j of jobs) {
    if (!j.expiresAt || j.status !== "active") continue;
    const days = Math.ceil((new Date(j.expiresAt).getTime() - now.getTime()) / 864e5);
    if (days >= 0 && days <= 5) out.push({ type: "deadline", title: `Bewerbungsfrist in ${days === 0 ? "weniger als 1 Tag" : `${days} Tag${days === 1 ? "" : "en"}`}`, body: `${j.title} · ${j.company}`, jobId: j.id });
  }
  return out;
}
