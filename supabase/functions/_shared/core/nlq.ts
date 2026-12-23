// Natürliche Sprache → Filter / Präferenzen (regelbasiert, DE/EN).
// Wird lokal verwendet; ist der KI-Dienst konfiguriert, übernimmt dieser die Auslegung
// und diese Funktion dient als Rückfallebene.

import type { ContractType, JobFilters, Preferences, RemoteType, Seniority } from "./types.ts";
import { EMPTY_FILTERS } from "./types.ts";
import { conceptLabel, extractConcepts } from "./taxonomy.ts";
import { findPlace } from "./geo.ts";

export interface ParsedQuery {
  filters: JobFilters;
  /** Menschlich lesbare Liste der erkannten Kriterien. */
  understood: string[];
  salaryTarget?: number;
}

function num(s: string): number {
  const k = /k\b/i.test(s);
  const n = Number(s.replace(/[^\d]/g, ""));
  return k ? n * 1000 : n;
}

export function parseQuery(text: string): ParsedQuery {
  const f: JobFilters = { ...EMPTY_FILTERS, remote: [], contracts: [], seniorities: [], sources: [], languages: [], concepts: [] };
  const understood: string[] = [];
  const t = ` ${text.toLowerCase()} `;
  let rest = text;
  const cut = (m: RegExpMatchArray | null) => { if (m) rest = rest.replace(m[0], " "); return m; };

  // Match-Score
  const ms = cut(rest.match(/(?:mindestens|min\.?|ab|at least|über|over)?\s*(\d{2,3})\s*%\s*(?:match|übereinstimmung|passung)/i)) ?? cut(rest.match(/match(?:-score)?\s*(?:von|ab|über|>=?|mindestens)?\s*(\d{2,3})\s*%?/i));
  if (ms) { f.minScore = Math.min(100, Number(ms[1])); understood.push(`Match ab ${f.minScore} %`); }

  // Pendelzeit
  const cm = cut(rest.match(/(?:innerhalb von|maximal|max\.?|höchstens|unter|within|up to)?\s*(\d{1,3})\s*(?:min(?:uten|utes)?\.?)(?:\s*(?:pendel\w*|arbeitsweg|fahr\w*|commute|von meinem wohnort(?: entfernt)?|entfernt))*/i));
  if (cm) { f.maxCommuteMinutes = Number(cm[1]); understood.push(`Pendelzeit bis ${f.maxCommuteMinutes} Min.`); }
  const hr = !cm && cut(rest.match(/(\d(?:[.,]\d)?)\s*(?:stunden?|h|hours?)\s*(?:pendel\w*|arbeitsweg|commute)/i));
  if (hr) { f.maxCommuteMinutes = Math.round(Number(hr[1].replace(",", ".")) * 60); understood.push(`Pendelzeit bis ${f.maxCommuteMinutes} Min.`); }

  // Radius
  const km = cut(rest.match(/(\d{1,3})\s*km(?:\s*(?:umkreis|radius|entfernt|distanz))?/i));
  if (km) { f.radiusKm = Number(km[1]); understood.push(`Umkreis ${f.radiusKm} km`); }

  // Gehalt
  let salaryTarget: number | undefined;
  const sal = cut(rest.match(/(?:mindestens|min\.?|ab|at least|über)?\s*(?:chf|fr\.?|sfr\.?)\s*(\d{2,3}(?:['’.\s]?\d{3})|\d{2,3}\s?k)\b/i)) ?? cut(rest.match(/(\d{2,3}(?:['’.\s]?\d{3})|\d{2,3}\s?k)\s*(?:chf|franken|fr\.)/i));
  if (sal) { const v = num(sal[1]); if (v >= 20000) { f.salaryMin = v; salaryTarget = v; understood.push(`Gehalt ab CHF ${v.toLocaleString("de-CH")}`); } }

  // Pensum
  const wl = cut(rest.match(/(\d{2,3})\s*(?:-|–|bis)\s*(\d{2,3})\s*%/)) ;
  if (wl) { f.workloadMin = Number(wl[1]); f.workloadMax = Number(wl[2]); understood.push(`Pensum ${f.workloadMin}–${f.workloadMax} %`); }
  else {
    const one = cut(rest.match(/(\d{2,3})\s*%\s*(?:pensum|stelle|anstellung)?/i));
    if (one && Number(one[1]) <= 100) { f.workloadMin = f.workloadMax = Number(one[1]); understood.push(`Pensum ${one[1]} %`); }
    else if (/\b(teilzeit|part[- ]time)\b/.test(t)) { f.workloadMax = 90; understood.push("Teilzeit"); }
    else if (/\b(vollzeit|full[- ]time)\b/.test(t)) { f.workloadMin = 100; understood.push("Vollzeit"); }
  }

  // Stufe
  const sen: [Seniority, RegExp, string][] = [
    ["entry", /\b(berufseinstieg|berufseinsteiger|einstiegsstelle|entry[- ]level|absolvent|graduate|wenig berufserfahrung|ohne berufserfahrung|little experience)/, "Berufseinstieg"],
    ["junior", /\b(junior|einsteiger)/, "Junior"],
    ["mid", /\b(mid[- ]?level|professional|erfahren\b)/, "Mid-Level"],
    ["senior", /\bsenior/, "Senior"],
    ["lead", /\b(leitung|führungsposition|team ?lead|head of|leadership role)/, "Leitung"],
  ];
  for (const [s, re, label] of sen) if (re.test(t)) { f.seniorities.push(s); understood.push(label); }
  if (f.seniorities.includes("entry") && !f.seniorities.includes("junior")) f.seniorities.push("junior");

  // Arbeitsmodell
  const rem: [RemoteType, RegExp, string][] = [
    ["remote", /\b(remote|homeoffice|home office|home-office|von zuhause)\b/, "Remote"],
    ["hybrid", /\bhybrid/, "Hybrid"],
    ["onsite", /\b(vor ort|on[- ]?site)\b/, "Vor Ort"],
  ];
  for (const [r, re, label] of rem) if (re.test(t)) { f.remote.push(r); understood.push(label); }
  if (f.remote.includes("remote") && /homeoffice|home office|home-office/.test(t) && !f.remote.includes("hybrid")) f.remote.push("hybrid");

  // Vertragsart
  const con: [ContractType, RegExp, string][] = [
    ["internship", /\b(praktikum|praktika|internship)/, "Praktikum"],
    ["trainee", /\btrainee/, "Trainee-Programm"],
    ["temporary", /\b(befristet|temporär|temporary)/, "Befristet"],
    ["permanent", /\b(festanstellung|unbefristet|permanent)/, "Festanstellung"],
  ];
  for (const [c, re, label] of con) if (re.test(t)) { f.contracts.push(c); understood.push(label); }

  // Aktualität
  if (/\b(heute|today)\b/.test(t)) { f.publishedWithinDays = 1; understood.push("Heute veröffentlicht"); }
  else if (/\b(diese woche|letzte woche|this week|neu(?:e|en)?\b)/.test(t)) { f.publishedWithinDays = 7; understood.push("Letzte 7 Tage"); }

  // Ort
  const place = findPlace(rest.replace(/\b(bern\w{2,}|basel\w{2,})/gi, " "));
  if (place && new RegExp(`\\b(in|bei|raum|region|um|near|around)\\s+${place.name.slice(0, 4)}`, "i").test(rest)) { f.location = place.name; understood.push(`Ort: ${place.name}`); }

  // Tätigkeitsfelder
  const concepts = extractConcepts(rest).filter((c) => !["communication", "teamwork", "independent", "analytical"].includes(c));
  if (concepts.length) { f.concepts = concepts; understood.push(`Bereiche: ${concepts.map(conceptLabel).join(", ")}`); }

  // Was übrig bleibt und kein Konzept ist, wird NICHT als Volltext erzwungen –
  // Füllwörter würden sonst alle Treffer ausschliessen.
  return { filters: f, understood, salaryTarget };
}

/** Freitext-Vorlieben → Präferenzen (nur erkannte Felder werden überschrieben). */
export function preferencesFromText(text: string, base: Preferences): { prefs: Preferences; understood: string[] } {
  const { filters: f, understood, salaryTarget } = parseQuery(text);
  const prefs: Preferences = { ...base, freeText: text };
  if (f.maxCommuteMinutes) prefs.maxCommuteMinutes = f.maxCommuteMinutes;
  if (f.radiusKm) prefs.maxCommuteKm = f.radiusKm;
  if (f.salaryMin) { prefs.salaryMin = f.salaryMin; prefs.salaryTarget = Math.max(base.salaryTarget ?? 0, salaryTarget ?? 0) || f.salaryMin; }
  if (f.workloadMin) prefs.workloadMin = f.workloadMin;
  if (f.workloadMax) prefs.workloadMax = f.workloadMax;
  if (f.seniorities.length) prefs.seniorities = f.seniorities;
  if (f.remote.length) prefs.workModels = f.remote;
  if (f.contracts.length) prefs.contracts = f.contracts;
  if (f.location) prefs.regions = [...new Set([...base.regions, f.location])];
  if (f.concepts.length) prefs.activities = [...new Set([...base.activities, ...f.concepts.map(conceptLabel)])];
  return { prefs, understood };
}
