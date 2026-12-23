// Dubletten-Erkennung, Zusammenführung mehrerer Quellen und Lebenszyklus
// (aktualisiert / abgelaufen / entfernt) von Stellenanzeigen.

import type { Job, JobSourceRef } from "./types.ts";
import { normCompany } from "./normalize.ts";
import { norm } from "./geo.ts";

function tokens(s: string): Set<string> {
  return new Set(norm(s).replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((t) => t.length > 1));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function mergeSources(a: JobSourceRef[], b: JobSourceRef[]): JobSourceRef[] {
  const map = new Map<string, JobSourceRef>();
  for (const s of [...a, ...b]) {
    const key = `${s.sourceId}:${s.externalId}`;
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, ...s, publishedAt: prev.publishedAt ?? s.publishedAt } : s);
  }
  return [...map.values()];
}

function earliest(a?: string, b?: string): string | undefined {
  if (!a) return b; if (!b) return a;
  return a < b ? a : b;
}

/** Führt zwei Einträge derselben Stelle zusammen; das längere Inserat gewinnt inhaltlich. */
export function mergeJob(a: Job, b: Job): Job {
  const rich = b.description.length > a.description.length ? b : a;
  const other = rich === a ? b : a;
  return {
    ...rich,
    id: a.id,
    fingerprint: a.fingerprint,
    companyLogo: rich.companyLogo ?? other.companyLogo,
    lat: rich.lat ?? other.lat, lng: rich.lng ?? other.lng, canton: rich.canton ?? other.canton,
    salaryMin: rich.salaryMin ?? other.salaryMin, salaryMax: rich.salaryMax ?? other.salaryMax,
    salaryCurrency: rich.salaryCurrency ?? other.salaryCurrency, salaryPeriod: rich.salaryPeriod ?? other.salaryPeriod,
    workloadMin: rich.workloadMin ?? other.workloadMin, workloadMax: rich.workloadMax ?? other.workloadMax,
    remote: rich.remote !== "unknown" ? rich.remote : other.remote,
    contract: rich.contract !== "unknown" ? rich.contract : other.contract,
    seniority: rich.seniority !== "unknown" ? rich.seniority : other.seniority,
    publishedAt: earliest(a.publishedAt, b.publishedAt),
    expiresAt: rich.expiresAt ?? other.expiresAt,
    firstSeenAt: earliest(a.firstSeenAt, b.firstSeenAt)!,
    lastCheckedAt: a.lastCheckedAt > b.lastCheckedAt ? a.lastCheckedAt : b.lastCheckedAt,
    sources: mergeSources(a.sources, b.sources),
    isSample: a.isSample && b.isSample,
  };
}

/**
 * Entfernt Dubletten innerhalb einer Liste: gleicher Fingerprint oder – bei gleicher
 * Firma und gleichem Ort – nahezu identischer Titel (Jaccard ≥ 0.8).
 */
export function dedupe(jobs: Job[]): { jobs: Job[]; duplicates: number } {
  const byFp = new Map<string, Job>();
  let duplicates = 0;
  for (const j of jobs) {
    const prev = byFp.get(j.fingerprint);
    if (prev) { byFp.set(j.fingerprint, mergeJob(prev, j)); duplicates++; } else byFp.set(j.fingerprint, j);
  }
  const groups = new Map<string, Job[]>();
  for (const j of byFp.values()) {
    const key = `${normCompany(j.company)}|${norm(j.city ?? j.location)}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(j);
  }
  const out: Job[] = [];
  for (const group of groups.values()) {
    const kept: { job: Job; tok: Set<string> }[] = [];
    for (const j of group) {
      const tok = tokens(j.title);
      const hit = kept.find((k) => jaccard(k.tok, tok) >= 0.8 && k.job.sources.every((s) => j.sources.every((t) => t.sourceId !== s.sourceId)));
      if (hit) { hit.job = mergeJob(hit.job, j); duplicates++; } else kept.push({ job: j, tok });
    }
    out.push(...kept.map((k) => k.job));
  }
  return { jobs: out, duplicates };
}

export interface ReconcileReport { added: number; updated: number; expired: number; removed: number; duplicates: number }

/**
 * Gleicht frisch geladene Stellen mit dem Bestand ab.
 * - Neue Stellen werden hinzugefügt, bekannte aktualisiert (inkl. `updatedAt` bei Textänderung).
 * - Stellen, deren Quelle erfolgreich abgefragt wurde, die dort aber fehlen, gelten als entfernt.
 * - Stellen mit überschrittenem Ablaufdatum gelten als abgelaufen.
 * Stellen aus Quellen, die gerade ausgefallen sind, bleiben unverändert erhalten.
 */
export function reconcile(existing: Job[], fresh: Job[], okSourceIds: string[], now: string): { jobs: Job[]; report: ReconcileReport } {
  const { jobs: freshDeduped, duplicates } = dedupe(fresh);
  const freshById = new Map(freshDeduped.map((j) => [j.id, j]));
  const report: ReconcileReport = { added: 0, updated: 0, expired: 0, removed: 0, duplicates };
  const out: Job[] = [];
  const seen = new Set<string>();

  for (const old of existing) {
    const f = freshById.get(old.id);
    if (f) {
      seen.add(old.id);
      const merged = mergeJob({ ...old, sources: old.sources.filter((s) => !okSourceIds.includes(s.sourceId)) }, f);
      const changed = old.contentHash !== f.contentHash;
      if (changed) report.updated++;
      out.push({ ...merged, firstSeenAt: old.firstSeenAt, contentHash: f.contentHash, lastCheckedAt: now, status: "active", updatedAt: changed ? now : old.updatedAt });
      continue;
    }
    // Nicht mehr geliefert: nur Quellen entfernen, die erfolgreich geprüft wurden.
    const remaining = old.sources.filter((s) => !okSourceIds.includes(s.sourceId));
    if (remaining.length === old.sources.length) { out.push(old); continue; }
    if (remaining.length > 0) { out.push({ ...old, sources: remaining, lastCheckedAt: now }); continue; }
    if (old.status === "active") report.removed++;
    out.push({ ...old, status: "removed", lastCheckedAt: now });
  }
  for (const f of freshDeduped) if (!seen.has(f.id)) { out.push(f); report.added++; }

  const today = now.slice(0, 10);
  const result = out.map((j) => {
    if (j.status === "active" && j.expiresAt && j.expiresAt.slice(0, 10) < today) { report.expired++; return { ...j, status: "expired" as const }; }
    return j;
  });
  // Entfernte/abgelaufene Stellen 30 Tage aufbewahren (für Bewerbungen), danach löschen.
  const cutoff = new Date(new Date(now).getTime() - 30 * 864e5).toISOString();
  return { jobs: result.filter((j) => j.status === "active" || j.lastCheckedAt > cutoff), report };
}
