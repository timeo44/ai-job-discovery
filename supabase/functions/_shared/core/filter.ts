// Filterlogik für die Jobliste (im Browser und für Suchaufträge).
//
// Harte Kriterien schliessen eine Stelle aus (Stichwort, Ort, Vertragsart …).
// Weiche Kriterien – Gehalt, Pensum, Erfahrungsstufe, Pendelzeit/Umkreis, Randerwähnung
// eines Themas – blenden eine Stelle
// NICHT aus: Sie bleibt sichtbar, steht hinter den exakten Treffern und trägt
// einen Hinweis («Gehalt unter CHF 80'000»). Mit `strict` werden auch diese
// Stellen ausgeblendet.

import type { EducationLevel, Job, JobFilters, MatchResult } from "./types.ts";
import { findPlace, haversineKm, norm } from "./geo.ts";
import { conceptLabel, conceptMentions } from "./taxonomy.ts";
import { termHit } from "./nlq.ts";

export interface Scored { job: Job; match: MatchResult; /** Abweichungen von weichen Suchkriterien. */ flags?: string[] }

export interface FilterContext {
  home?: { lat: number; lng: number };
  /** Mindestgehalt aus dem Profil: tiefere, veröffentlichte Löhne werden gekennzeichnet (nie ausgeblendet). */
  salaryWish?: number;
}

const EDU: Record<EducationLevel, number> = { none: 0, apprenticeship: 1, hf: 2, bachelor: 3, master: 4, phd: 5 };
/** Bis zu diesem Faktor über dem Limit gilt Pendelzeit/Umkreis als Abweichung, darüber als Ausschluss. */
const DISTANCE_TOLERANCE = 1.5;
/** So oft muss ein Tätigkeitsfeld im Inseratetext vorkommen, wenn es nicht im Titel steht. */
const MIN_MENTIONS = 2;
const strengths = new WeakMap<Job, Map<string, number>>();
/** 100 = Feld steht im Titel; sonst Anzahl Erwähnungen im Inserat. */
function fieldStrength(j: Job, concept: string): number {
  let m = strengths.get(j);
  if (!m) strengths.set(j, (m = new Map()));
  let v = m.get(concept);
  if (v === undefined) {
    v = conceptMentions(concept, `${j.title} ${j.department ?? ""}`) ? 100 : Math.min(50, conceptMentions(concept, j.description));
    m.set(concept, v);
  }
  return v;
}
const SENIORITY: Record<string, string> = { entry: "Berufseinstieg", junior: "Junior", mid: "Mid-Level", senior: "Senior", lead: "Leitung" };
const chf = (n: number) => `CHF ${Math.round(n).toLocaleString("de-CH")}`;

/** Jahreslohn-Obergrenze einer Stelle in CHF, sofern veröffentlicht. */
export function annualSalaryMax(j: Job): number | undefined {
  if (!j.salaryMin || (j.salaryCurrency && j.salaryCurrency !== "CHF")) return undefined;
  const v = j.salaryMax ?? j.salaryMin;
  return v * (j.salaryPeriod === "month" ? 13 : j.salaryPeriod === "hour" ? 2080 : 1);
}

export function filterJobs(list: Scored[], f: JobFilters, ctx: FilterContext = {}): Scored[] {
  const title = norm(f.title), company = norm(f.company), industry = norm(f.industry);
  // Stichwörter: jedes Wort muss vorkommen (Wortstamm; Titel oder Inseratetext). Wörter, die in
  // keiner einzigen Stelle vorkommen, sind vermutlich Füllwörter und werden nicht erzwungen.
  const words = [...(f.terms ?? []), ...norm(f.query).split(/[^\p{L}\d+#.\-]+/u).filter((w) => w.length >= 2)];
  const terms = [...new Set(words)].filter((t) => list.some((s) => termHit(s.job, t)));
  const center = f.location ? findPlace(f.location) : undefined;
  const origin = center ?? ctx.home;
  const now = Date.now();
  const rank = new Map<string, number>();
  const out: Scored[] = [];

  for (const s of list) {
    const { job: j, match: m } = s;
    const flags: string[] = [];
    let relevance = 0;

    // ── Harte Kriterien ──
    if (terms.length) {
      let miss = false;
      for (const t of terms) { const h = termHit(j, t); if (!h) { miss = true; break; } relevance += h; }
      if (miss) continue;
    }
    if (f.concepts.length) {
      // Tätigkeitsfeld: voller Treffer, wenn das Feld im Titel steht oder im Inserat ein Thema ist
      // (mehrfach erwähnt). Eine einzelne Randerwähnung («… arbeitet mit Marketing zusammen») bleibt
      // sichtbar, wird aber gekennzeichnet und hinten einsortiert.
      let best = 0, bestId = f.concepts[0];
      for (const c of f.concepts) { const v = fieldStrength(j, c); if (v > best) { best = v; bestId = c; } }
      if (best === 0) continue;
      if (best < MIN_MENTIONS) flags.push(`«${conceptLabel(bestId)}» wird nur am Rande erwähnt`);
      relevance += best;
    }
    if (f.excludeTerms?.some((t) => termHit(j, t))) continue;
    if (f.excludeRemote?.includes(j.remote)) continue;
    if (f.excludeContracts?.includes(j.contract)) continue;
    if (f.excludeSeniorities?.includes(j.seniority)) continue;
    if (f.excludeLanguages?.some((l) => j.languages.includes(l))) continue;
    if (title && !norm(j.title).includes(title)) continue;
    if (company && !norm(j.company).includes(company)) continue;
    if (industry && j.industry !== f.industry && !norm(j.description.slice(0, 900)).includes(industry)) continue;
    if (f.location && !f.radiusKm && j.remote !== "remote") {
      if (!norm(j.location).includes(norm(f.location)) && j.city !== center?.name && !(center && j.canton === center.canton)) continue;
    }
    if (f.remote.length && !f.remote.includes(j.remote)) continue;
    if (f.contracts.length && !f.contracts.includes(j.contract)) continue;
    if (f.publishedWithinDays) {
      const d = j.publishedAt ?? j.firstSeenAt;
      if (now - new Date(d).getTime() > f.publishedWithinDays * 864e5) continue;
    }
    if (f.sources.length && !j.sources.some((x) => f.sources.includes(x.sourceId))) continue;
    if (f.minScore && m.score < f.minScore) continue;
    if (f.languages.length && j.languages.length && !f.languages.every((l) => j.languages.includes(l))) continue;
    if (f.education && j.education && EDU[j.education as EducationLevel] > EDU[f.education]) continue;

    // ── Weiche Kriterien: kennzeichnen statt ausblenden ──
    if (f.radiusKm && origin && j.remote !== "remote") {
      if (j.lat === undefined || j.lng === undefined) continue;
      const km = haversineKm(origin, { lat: j.lat, lng: j.lng });
      if (km > f.radiusKm * DISTANCE_TOLERANCE) continue;
      if (km > f.radiusKm) flags.push(`${Math.round(km)} km entfernt (gesucht: bis ${f.radiusKm} km)`);
    }
    if (f.maxCommuteMinutes && j.remote !== "remote") {
      if (m.commuteMinutes === undefined || m.commuteMinutes > f.maxCommuteMinutes * DISTANCE_TOLERANCE) continue;
      if (m.commuteMinutes > f.maxCommuteMinutes) flags.push(`Pendelzeit ca. ${m.commuteMinutes} Min. (gesucht: bis ${f.maxCommuteMinutes})`);
    }
    if (f.seniorities.length && j.seniority !== "unknown" && !f.seniorities.includes(j.seniority)) flags.push(`Stufe ${SENIORITY[j.seniority] ?? j.seniority} (gesucht: ${f.seniorities.map((x) => SENIORITY[x] ?? x).join("/")})`);
    // Gehalt: Stellen ohne Angabe bleiben unmarkiert; bekannte tiefere Löhne werden gekennzeichnet.
    const pay = annualSalaryMax(j), wanted = f.salaryMin ?? ctx.salaryWish;
    if (pay !== undefined && wanted && pay < wanted) flags.push(`Gehalt bis ${chf(pay)} – unter ${f.salaryMin ? "gesuchten" : "deinem Wunsch von"} ${chf(wanted)}`);
    if (f.workloadMin && j.workloadMax !== undefined && j.workloadMax < f.workloadMin) flags.push(`Pensum bis ${j.workloadMax} % (gesucht: ab ${f.workloadMin} %)`);
    if (f.workloadMax && j.workloadMin !== undefined && j.workloadMin > f.workloadMax) flags.push(`Pensum ab ${j.workloadMin} % (gesucht: bis ${f.workloadMax} %)`);

    // Der Gehaltshinweis aus dem Profil allein macht eine Stelle nicht zur «Abweichung».
    const deviates = flags.length > 0 && !(flags.length === 1 && !f.salaryMin && flags[0].startsWith("Gehalt"));
    if (f.strict && deviates) continue;
    rank.set(j.id, (deviates ? 0 : 1000) + relevance);
    out.push(flags.length ? { ...s, flags } : s);
  }
  // Exakte Treffer zuerst, dann nach Relevanz der Stichwörter, dann nach Match-Score.
  const searching = terms.length > 0 || f.concepts.length > 0;
  return out.sort((a, b) => {
    const ra = rank.get(a.job.id)!, rb = rank.get(b.job.id)!;
    const da = Math.floor(ra / 1000), db = Math.floor(rb / 1000);
    if (da !== db) return db - da;
    if (searching && ra !== rb) return rb - ra;
    return b.match.score - a.match.score;
  });
}

export function activeFilterCount(f: JobFilters): number {
  return [f.query, f.title, f.company, f.industry, f.location, f.radiusKm, f.maxCommuteMinutes, f.salaryMin, f.workloadMin, f.workloadMax,
    f.remote.length, f.contracts.length, f.seniorities.length, f.publishedWithinDays, f.sources.length, f.minScore, f.languages.length, f.education,
    f.concepts.length, f.terms?.length, f.excludeTerms?.length, f.excludeRemote?.length, f.excludeContracts?.length, f.excludeSeniorities?.length,
    f.excludeLanguages?.length, f.strict].filter(Boolean).length;
}
