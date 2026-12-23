"use client";

import { useMemo } from "react";
import type { EducationLevel, Job, JobFilters, MatchResult } from "@core/types.ts";
import { findPlace, haversineKm, norm } from "@core/geo.ts";
import { coverage } from "@core/taxonomy.ts";
import { fmt } from "@core/matching.ts";
import { useStore } from "./store";

const EDU: Record<EducationLevel, number> = { none: 0, apprenticeship: 1, hf: 2, bachelor: 3, master: 4, phd: 5 };

export interface Scored { job: Job; match: MatchResult }

export function filterJobs(list: Scored[], f: JobFilters, home?: { lat: number; lng: number }): Scored[] {
  const q = norm(f.query), title = norm(f.title), company = norm(f.company), industry = norm(f.industry);
  const center = f.location ? findPlace(f.location) : undefined;
  const origin = center ?? home;
  const now = Date.now();
  return list.filter(({ job: j, match: m }) => {
    if (q && !norm(`${j.title} ${j.company} ${j.location} ${j.description}`).includes(q)) return false;
    if (title && !norm(j.title).includes(title)) return false;
    if (company && !norm(j.company).includes(company)) return false;
    if (industry && j.industry !== f.industry && !norm(j.description.slice(0, 900)).includes(industry)) return false;
    if (f.location && !f.radiusKm && j.remote !== "remote") {
      if (!norm(j.location).includes(norm(f.location)) && j.city !== center?.name && !(center && j.canton === center.canton)) return false;
    }
    if (f.radiusKm && origin && j.remote !== "remote") {
      if (j.lat === undefined || j.lng === undefined) return false;
      if (haversineKm(origin, { lat: j.lat, lng: j.lng }) > f.radiusKm) return false;
    }
    if (f.maxCommuteMinutes && j.remote !== "remote") {
      if (m.commuteMinutes === undefined || m.commuteMinutes > f.maxCommuteMinutes) return false;
    }
    // Gehalt: Stellen ohne Angabe werden nicht ausgeschlossen (nur bekannte, zu tiefe Löhne).
    if (f.salaryMin && j.salaryMin && j.salaryCurrency === "CHF") {
      const max = (j.salaryMax ?? j.salaryMin) * (j.salaryPeriod === "month" ? 13 : 1);
      if (max < f.salaryMin) return false;
    }
    if (f.workloadMin && j.workloadMax !== undefined && j.workloadMax < f.workloadMin) return false;
    if (f.workloadMax && j.workloadMin !== undefined && j.workloadMin > f.workloadMax) return false;
    if (f.remote.length && !f.remote.includes(j.remote)) return false;
    if (f.contracts.length && !f.contracts.includes(j.contract)) return false;
    if (f.seniorities.length && j.seniority !== "unknown" && !f.seniorities.includes(j.seniority)) return false;
    if (f.publishedWithinDays) {
      const d = j.publishedAt ?? j.firstSeenAt;
      if (now - new Date(d).getTime() > f.publishedWithinDays * 864e5) return false;
    }
    if (f.sources.length && !j.sources.some((s) => f.sources.includes(s.sourceId))) return false;
    if (f.minScore && m.score < f.minScore) return false;
    if (f.languages.length && j.languages.length && !f.languages.every((l) => j.languages.includes(l))) return false;
    if (f.education && j.education && EDU[j.education as EducationLevel] > EDU[f.education]) return false;
    if (f.concepts.length) {
      const cov = coverage(f.concepts, j.skills);
      if (cov.exact.length === 0 && cov.related.length < Math.min(2, f.concepts.length)) return false;
    }
    return true;
  });
}

export function activeFilterCount(f: JobFilters): number {
  return [f.query, f.title, f.company, f.industry, f.location, f.radiusKm, f.maxCommuteMinutes, f.salaryMin, f.workloadMin, f.workloadMax,
    f.remote.length, f.contracts.length, f.seniorities.length, f.publishedWithinDays, f.sources.length, f.minScore, f.languages.length, f.education, f.concepts.length]
    .filter(Boolean).length;
}

/** Alle aktiven, nicht ausgeblendeten und nicht ausgeschlossenen Stellen mit Match, absteigend sortiert. */
export function useScoredJobs(): Scored[] {
  const jobs = useStore((s) => s.jobs), matches = useStore((s) => s.matches), interactions = useStore((s) => s.interactions);
  return useMemo(() => jobs
    .filter((j) => j.status === "active" && matches[j.id] && !matches[j.id].excluded && !interactions[j.id]?.hidden)
    .map((job) => ({ job, match: matches[job.id] }))
    .sort((a, b) => b.match.score - a.match.score), [jobs, matches, interactions]);
}

export function useHome(): { lat: number; lng: number } | undefined {
  const lat = useStore((s) => s.profile.lat), lng = useStore((s) => s.profile.lng), city = useStore((s) => s.profile.city);
  return useMemo(() => {
    if (lat !== undefined && lng !== undefined) return { lat, lng };
    const p = findPlace(city);
    return p ? { lat: p.lat, lng: p.lng } : undefined;
  }, [lat, lng, city]);
}

export function useFilteredJobs(): Scored[] {
  const all = useScoredJobs(), filters = useStore((s) => s.filters), home = useHome();
  return useMemo(() => filterJobs(all, filters, home), [all, filters, home]);
}

// --- Formatierung (Schweizer Konventionen) -----------------------------------

export function fmtDate(iso?: string): string {
  if (!iso) return "nicht angegeben";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "nicht angegeben";
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

export function fmtAgo(iso?: string): string {
  if (!iso) return "Datum unbekannt";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return days <= 0 ? "heute" : days === 1 ? "gestern" : days < 30 ? `vor ${days} Tagen` : fmtDate(iso);
}

export function fmtSalary(j: Job): string | undefined {
  if (!j.salaryMin) return undefined;
  const cur = j.salaryCurrency ?? "CHF";
  const range = j.salaryMax && j.salaryMax !== j.salaryMin ? `${fmt(j.salaryMin)}–${fmt(j.salaryMax)}` : fmt(j.salaryMin);
  return `${cur} ${range}${j.salaryPeriod === "month" ? " / Monat" : j.salaryPeriod === "year" ? " / Jahr" : ""}`;
}

export function fmtWorkload(j: Job): string | undefined {
  if (j.workloadMin === undefined) return undefined;
  return j.workloadMax && j.workloadMax !== j.workloadMin ? `${j.workloadMin}–${j.workloadMax} %` : `${j.workloadMin} %`;
}

export function isNew(j: Job, days = 3): boolean {
  return Date.now() - new Date(j.publishedAt ?? j.firstSeenAt).getTime() < days * 864e5;
}

export function download(name: string, content: string, mime = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
