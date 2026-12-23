"use client";

import { useMemo } from "react";
import type { Job } from "@core/types.ts";
import { filterJobs, type Scored } from "@core/filter.ts";
import { findPlace } from "@core/geo.ts";
import { fmt } from "@core/matching.ts";
import { useStore } from "./store";

export { filterJobs, activeFilterCount, type Scored } from "@core/filter.ts";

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
  const salaryWish = useStore((s) => s.prefs.salaryMin);
  return useMemo(() => filterJobs(all, filters, { home, salaryWish }), [all, filters, home, salaryWish]);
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
