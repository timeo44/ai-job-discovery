// Natürliche Sprache → Filter / Präferenzen (regelbasiert, DE/EN).
// Wird lokal verwendet; ist der KI-Dienst konfiguriert, übernimmt dieser die Auslegung
// und diese Funktion dient als Rückfallebene.

import type { ContractType, Job, JobFilters, Preferences, Seniority } from "./types.ts";
import { EMPTY_FILTERS } from "./types.ts";
import { conceptLabel, extractConcepts } from "./taxonomy.ts";
import { findPlace, norm } from "./geo.ts";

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

/** Füllwörter, die nie als Stichwort gelten. */
const STOP = new Set(`zeige zeig mir mich bitte suche such finde find gib alle alles jobs job stellen stelle stellenangebote stellenangebot angebote
arbeit arbeiten arbeitsstelle position positionen rolle rollen passende passend passenden gute guten gut beste besten spannende interessante
der die das den dem des ein eine einen einem einer eines und oder aber auch nur noch sowie als wie für fuer mit ohne von vom zu zur zum bei im in an am auf aus
ab bis um über ueber unter nach vor durch gegen pro je per the a an of for with and or in at on to from is are me my show find all any jobs job
ich du wir sie es man mein meine meinen meinem dein deine welche welcher welches was wo wer die sind ist sein hat haben kann können soll sollen möchte will
bereich bereiche bereichen thema themen richtung art branche branchen firma firmen unternehmen arbeitgeber
mindestens maximal max min höchstens wenigstens circa ca etwa rund innerhalb entfernt entfernung wohnort pendelzeit pendeln arbeitsweg umkreis radius
gehalt lohn salär jahresgehalt jahreslohn brutto netto jahr monat verdienen verdienst pensum prozent match score übereinstimmung
aktuell aktuelle aktuellen derzeit momentan gerade jetzt neu neue neuen neuste neuesten heute gestern woche tage tagen
schweiz switzerland suisse region raum nähe naehe kanton stadt ort grossraum
hoch hohem hohen hohes viel viele wenig mehr weniger sehr gern gerne lieber möglichst idealerweise optional möglich`.split(/\s+/));

const NEG = "(?:ohne|keine?n?|kein|nicht|no|without|not)";

/** Entfernung, die bei geschätzter Pendelzeit `minutes` gerade noch erreichbar ist (Umkehrung der Schätzformel). */
function kmForMinutes(minutes: number): number {
  const est = (km: number) => { if (km < 1) return 10; const speed = km < 10 ? 28 : km < 40 ? 48 : 62; return 10 + ((km * 1.3) / speed) * 60; };
  let km = 1;
  while (km < 300 && est(km + 1) <= minutes) km++;
  return km;
}

/** Wortstamm für die Stichwortsuche: häufige Endungen entfernen, damit «Projektleiterin» auch «Projektleiter» findet. */
export function stem(term: string): string {
  const t = term.toLowerCase();
  if (t.length <= 5) return t;
  return t.replace(/(innen|in|en|er|e|s)$/u, (m) => (t.length - m.length >= 5 ? "" : m));
}

/** Text einer Stelle, gegen den Stichwörter geprüft werden. */
const haystacks = new WeakMap<Job, { title: string; all: string }>();
function haystack(j: Job) {
  let h = haystacks.get(j);
  if (!h) {
    const title = `${j.title} ${j.company} ${j.department ?? ""}`.toLowerCase();
    h = { title, all: `${title} ${j.location} ${j.description}`.toLowerCase() };
    haystacks.set(j, h);
  }
  return h;
}
/** 2 = Treffer im Titel/Firma, 1 = Treffer im Inseratetext, 0 = kein Treffer. */
export function termHit(j: Job, term: string): 0 | 1 | 2 {
  const s = stem(term), h = haystack(j);
  return h.title.includes(s) ? 2 : h.all.includes(s) ? 1 : 0;
}

export interface QueryContext {
  /** Firmennamen aus dem geladenen Bestand, damit «bei Scandit» als Firmenfilter erkannt wird. */
  companies?: string[];
  /** Für Profil-Präferenzen: «45 Minuten ab Winterthur» bleibt eine Pendelzeit und wird nicht in einen Umkreis umgerechnet. */
  keepCommute?: boolean;
}

export function parseQuery(text: string, ctx: QueryContext = {}): ParsedQuery {
  const f: JobFilters = { ...EMPTY_FILTERS, remote: [], contracts: [], seniorities: [], sources: [], languages: [], concepts: [] };
  const understood: string[] = [];
  let rest = ` ${norm(text).replace(/[«»"“”„]/g, " ")} `;
  /** Sucht im noch nicht verarbeiteten Text und schneidet den Treffer heraus. */
  const take = (re: RegExp) => { const m = rest.match(re); if (m) rest = rest.replace(m[0], "  "); return m; };
  const has = (re: RegExp) => re.test(rest);

  // ── Stufe «Berufseinstieg» zuerst: «ohne Berufserfahrung» ist keine Verneinung ──
  if (take(/\b(berufseinstieg\w*|berufseinsteiger\w*|einstiegsstelle\w*|entry[- ]level|absolvent\w*|graduates?|(?:wenig|ohne|keine|little|no) (?:berufs)?(?:erfahrung|experience))/)) { f.seniorities.push("entry", "junior"); understood.push("Berufseinstieg"); }

  // ── Verneinungen: «ohne Führungsverantwortung», «kein Praktikum», «nicht remote» ──
  const neg: { re: RegExp; apply: () => void; label: string }[] = [
    { re: new RegExp(`${NEG} (?:reines? |nur )?(?:remote|home ?-?office)\\w*`), apply: () => (f.excludeRemote = ["remote"]), label: "Nicht remote" },
    { re: new RegExp(`${NEG} (?:führung\\w*|personalverantwortung|personalführung|leitung\\w*|leadership|teamleitung|management ?verantwortung)`), apply: () => (f.excludeSeniorities = ["lead"]), label: "Ohne Führungsverantwortung" },
    { re: new RegExp(`${NEG} (?:praktikum|praktika|internship)\\w*`), apply: () => (f.excludeContracts = [...(f.excludeContracts ?? []), "internship"]), label: "Kein Praktikum" },
    { re: new RegExp(`${NEG} (?:befristet\\w*|temporär\\w*|temporary|temporärstelle\\w*)`), apply: () => (f.excludeContracts = [...(f.excludeContracts ?? []), "temporary"]), label: "Nicht befristet" },
    { re: new RegExp(`${NEG} (?:trainee)\\w*`), apply: () => (f.excludeContracts = [...(f.excludeContracts ?? []), "trainee"]), label: "Kein Trainee-Programm" },
    { re: new RegExp(`${NEG} senior\\w*`), apply: () => (f.excludeSeniorities = [...(f.excludeSeniorities ?? []), "senior"]), label: "Keine Senior-Stellen" },
    { re: new RegExp(`${NEG} (?:deutsch\\w*|german)(?: ?kenntnisse| nötig| erforderlich| required)*`), apply: () => (f.excludeLanguages = ["Deutsch"]), label: "Deutsch nicht verlangt" },
    { re: new RegExp(`${NEG} (?:französisch\\w*|french)(?: ?kenntnisse| nötig| erforderlich| required)*`), apply: () => (f.excludeLanguages = [...(f.excludeLanguages ?? []), "Französisch"]), label: "Französisch nicht verlangt" },
  ];
  for (const n of neg) if (take(n.re)) { n.apply(); understood.push(n.label); }
  // Allgemeine Verneinung: das folgende Wort wird zum Ausschlussbegriff.
  for (;;) {
    const m = take(new RegExp(`\\b${NEG} (?!mehr\\b|weniger\\b|nur\\b|unbedingt\\b|zu\\b|als\\b|länger\\b|weiter\\b)([\\p{L}][\\p{L}\\-+#.]{3,})`, "u"));
    if (!m) break;
    if (!STOP.has(m[1])) { f.excludeTerms = [...(f.excludeTerms ?? []), m[1]]; understood.push(`Ohne «${m[1]}»`); }
  }

  // ── Match-Score ──
  const ms = take(/(?:mindestens|min\.?|ab|at least|über|over)?\s*(\d{2,3})\s*%\s*(?:match|übereinstimmung|passung)/) ?? take(/match(?:-score)?\s*(?:von|ab|über|>=?|mindestens)?\s*(\d{2,3})\s*%?/);
  if (ms) { f.minScore = Math.min(100, Number(ms[1])); understood.push(`Match ab ${f.minScore} %`); }

  // ── Pendelzeit und Umkreis ──
  let minutes: number | undefined;
  const cm = take(/(?:innerhalb von|maximal|max\.?|höchstens|unter|within|up to|nicht mehr als)?\s*(\d{1,3})\s*min(?:uten|utes|\.)?(?:\s*(?:pendel\w*|arbeitsweg|fahr\w*|commute|von meinem wohnort|entfernt))*/);
  if (cm) minutes = Number(cm[1]);
  else {
    const hr = take(/(?:innerhalb von|maximal|max\.?|höchstens|unter|within|up to|nicht mehr als)?\s*(\d(?:[.,]\d)?|einer|eine|one)\s*(?:stunden?|std\.?|hours?|h)\b(?:\s*(?:pendel\w*|arbeitsweg|fahr\w*|commute|entfernt))*/);
    if (hr) minutes = Math.round((/^\d/.test(hr[1]) ? Number(hr[1].replace(",", ".")) : 1) * 60);
  }
  const km = take(/(?:innerhalb von|maximal|max\.?|höchstens|im umkreis von|umkreis|within)?\s*(\d{1,3})\s*km(?:\s*(?:umkreis|radius|entfernt|distanz))*/);
  if (km) f.radiusKm = Number(km[1]);

  // ── Gehalt (mit oder ohne «CHF»; Monatslöhne werden auf 13 Monatslöhne hochgerechnet) ──
  let salaryTarget: number | undefined;
  const AMOUNT = "(\\d{2,3}(?:['’.\\s]?\\d{3})|\\d{1,3}\\s?k|\\d{4,6})";
  const sal = take(new RegExp(`(?:mindestens|min\\.?|ab|at least|über|mehr als)?\\s*(?:chf|sfr\\.?|fr\\.)\\s*${AMOUNT}\\b`))
    ?? take(new RegExp(`${AMOUNT}\\s*(?:chf|franken|fr\\.|sfr)`))
    ?? take(new RegExp(`(?:jahresgehalt|jahreslohn|gehalt|lohn|salär|salary|verdien\\w*)\\D{0,25}${AMOUNT}\\b`))
    ?? take(/(?:mindestens|min\.?|ab|at least|über|mehr als)\s*(\d{2,3}['’]\d{3}|\d{2,3}\s?k)\b/)
    ?? take(/\b(\d{2,3}['’]\d{3})\b/)
    ?? take(/\b(\d{2,3}\s?k)\b/);
  if (sal) {
    let v = num(sal[1]);
    const monthly = has(/\b(pro monat|monatlich|im monat|monatslohn|per month|monthly)\b/) || (v >= 2500 && v < 20000);
    if (monthly && v < 20000) { v *= 13; take(/\b(pro monat|monatlich|im monat|monatslohn|per month|monthly)\b/); }
    if (v >= 20000 && v <= 500000) { f.salaryMin = v; salaryTarget = v; understood.push(`Gehalt ab CHF ${v.toLocaleString("de-CH")}${monthly ? " (aus Monatslohn × 13)" : ""}`); }
  }

  // ── Pensum ──
  const wl = take(/(\d{2,3})\s*(?:-|–|bis|to)\s*(\d{2,3})\s*%/);
  if (wl) { f.workloadMin = Number(wl[1]); f.workloadMax = Number(wl[2]); understood.push(`Pensum ${f.workloadMin}–${f.workloadMax} %`); }
  else {
    const one = take(/(mindestens|min\.?|ab|at least|maximal|max\.?|höchstens|bis zu|bis|up to)?\s*(\d{2,3})\s*(?:%|prozent)\s*(?:pensum|stelle|anstellung)?/);
    const v = one ? Number(one[2]) : 0;
    if (one && v >= 10 && v <= 100) {
      if (/^(mindestens|min|ab|at least)/.test(one[1] ?? "")) { f.workloadMin = v; understood.push(`Pensum ab ${v} %`); }
      else if (one[1]) { f.workloadMax = v; understood.push(`Pensum bis ${v} %`); }
      else { f.workloadMin = f.workloadMax = v; understood.push(`Pensum ${v} %`); }
    }
  }
  // «Teilzeit»/«Vollzeit» immer verbrauchen; sie setzen das Pensum nur, wenn keine Zahl genannt wurde.
  const pt = take(/\b(teilzeit\w*|part[- ]time)\b/), ft = take(/\b(vollzeit\w*|full[- ]time)\b/);
  if (f.workloadMin === undefined && f.workloadMax === undefined) {
    if (pt) { f.workloadMax = 90; understood.push("Teilzeit"); }
    else if (ft) { f.workloadMin = 100; understood.push("Vollzeit"); }
  }

  // ── Stufe ──
  const sen: [Seniority, RegExp, string][] = [
    ["junior", /\b(junior\w*|einsteiger\w*)/, "Junior"],
    ["mid", /\b(mid[- ]?level|professional|erfahren\b)/, "Mid-Level"],
    ["senior", /\bsenior\w*/, "Senior"],
    ["lead", /\b(leitungsfunktion|führungsposition|führungsfunktion|führungsverantwortung|team ?lead\w*|teamleiter\w*|head of|leadership role)/, "Leitung"],
  ];
  for (const [s, re, label] of sen) if (take(re) && !f.seniorities.includes(s)) { f.seniorities.push(s); understood.push(label); }

  // ── Arbeitsmodell ──
  const home = take(/\b(home ?-?office|von zuhause|von zu hause)\w*/);
  if (take(/\b(remote|fully remote|ortsunabhängig)\w*/) || home) { f.remote.push("remote"); understood.push(home ? "Homeoffice" : "Remote"); }
  if (take(/\bhybrid\w*/) || home) { if (!f.remote.includes("hybrid")) f.remote.push("hybrid"); if (!home) understood.push("Hybrid"); }
  if (take(/\b(vor ort|on[- ]?site|präsenz\w*)\b/)) { f.remote.push("onsite"); understood.push("Vor Ort"); }

  // ── Vertragsart ──
  const con: [ContractType, RegExp, string][] = [
    ["internship", /\b(praktikum|praktika|praktikant\w*|internship)\w*/, "Praktikum"],
    ["trainee", /\btrainee\w*/, "Trainee-Programm"],
    ["temporary", /\b(befristet\w*|temporär\w*|temporary)/, "Befristet"],
    ["permanent", /\b(festanstellung|feste? anstellung|unbefristet\w*|permanent)/, "Festanstellung"],
  ];
  for (const [c, re, label] of con) if (take(re)) { f.contracts.push(c); understood.push(label); }

  // ── Aktualität ──
  const days = take(/\b(?:letzten?|vergangenen?|last)\s*(\d{1,2})\s*(?:tagen?|days?)\b/);
  if (days) { f.publishedWithinDays = Number(days[1]); understood.push(`Letzte ${days[1]} Tage`); }
  else if (take(/\b(heute|today)\b/)) { f.publishedWithinDays = 1; understood.push("Heute veröffentlicht"); }
  else if (take(/\b(gestern|yesterday)\b/)) { f.publishedWithinDays = 2; understood.push("Seit gestern"); }
  else if (take(/\b(diese[rnm]? woche|letzte[rn]? woche|this week|last week)\b/) || take(/\b(neu(?:e|en|este|esten|ste|sten)?|new|aktuell\w*)\b/)) { f.publishedWithinDays = 7; understood.push("Letzte 7 Tage"); }
  else if (take(/\b(diese[nm]? monat|letzte[nr]? monat|this month)\b/)) { f.publishedWithinDays = 30; understood.push("Letzte 30 Tage"); }

  // ── Sprache der Stelle ──
  if (take(/\b(englischsprachig\w*|auf englisch|in english|english[- ]speaking|englisch als arbeitssprache)\b/)) { f.languages.push("Englisch"); understood.push("Englisch verlangt"); }

  // ── Firma (nur Namen, die im Bestand vorkommen) ──
  const firms = [...new Set((ctx.companies ?? []).map((c) => c.trim()).filter((c) => c.length >= 3))].sort((a, b) => b.length - a.length);
  for (const c of firms) {
    const key = norm(c).replace(/\b(ag|sa|gmbh|ltd|inc|llc|se)\b\.?/g, "").trim();
    if (key.length < 3 || STOP.has(key)) continue;
    const i = rest.indexOf(` ${key}`);
    if (i < 0 || /[\p{L}\d]/u.test(rest[i + key.length + 1] ?? " ")) continue;
    f.company = key; understood.push(`Firma: ${c}`);
    rest = rest.replace(new RegExp(`(?:\\b(?:bei|von|at)\\s+)?${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "  ");
    break;
  }

  // ── Ort: mit Präposition immer, alleinstehend bei eindeutigen Namen ──
  const place = findPlace(rest.replace(/\b(bern\w{2,}|basel\w{2,})/g, " "));
  if (place) {
    const stub = norm(place.name).slice(0, 4).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const withPrep = rest.match(new RegExp(`\\b(in|bei|raum|region|grossraum|um|nähe|nahe|near|around|kanton|im kanton|ab|von|aus|from)\\s+(?:der |dem |the )?${stub}[\\p{L}.\\- ]{0,14}?(?=[ ,.;]|$)`, "u"));
    const alone = !withPrep && place.name.length >= 5 && !/^(baden|wil|buchs|stein|horn|lachen|wald|au)$/i.test(place.name) && rest.match(new RegExp(`\\b${stub}[\\p{L}.\\-]*`, "u"));
    const hit = withPrep ?? alone;
    if (hit) {
      rest = rest.replace(hit[0], "  ");
      f.location = place.name;
      // «45 Minuten ab Winterthur»: Pendelzeit bezieht sich auf diesen Ort, nicht auf den Wohnort.
      if (minutes !== undefined && !f.radiusKm && !ctx.keepCommute) { f.radiusKm = kmForMinutes(minutes); understood.push(`Bis ca. ${minutes} Min. ab ${place.name} (≈ ${f.radiusKm} km)`); minutes = undefined; }
      else understood.push(f.radiusKm ? `${f.radiusKm} km um ${place.name}` : `Ort: ${place.name}`);
    }
  }
  if (minutes !== undefined) { f.maxCommuteMinutes = minutes; understood.push(`Pendelzeit bis ${minutes} Min.`); }
  if (f.radiusKm && !f.location) understood.push(`Umkreis ${f.radiusKm} km`);

  // ── Tätigkeitsfelder (semantisch über die Taxonomie) ──
  const concepts = extractConcepts(rest).filter((c) => !["communication", "teamwork", "independent", "analytical"].includes(c));
  if (concepts.length) { f.concepts = concepts; understood.push(`Bereiche: ${concepts.map(conceptLabel).join(", ")}`); }

  // ── Übrige Wörter → Stichwörter. Wörter, die bereits ein Tätigkeitsfeld ergeben, zählen nicht doppelt. ──
  const words = rest.split(/[^\p{L}\d+#.\-]+/u).map((w) => w.replace(/^[.\-]+|[.\-]+$/g, "")).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  const covered = new Set<number>();
  words.forEach((w, i) => {
    if (extractConcepts(w).length) covered.add(i);
    if (i + 1 < words.length && extractConcepts(`${w} ${words[i + 1]}`).length && !extractConcepts(w).length && !extractConcepts(words[i + 1]).length) { covered.add(i); covered.add(i + 1); }
  });
  const terms = [...new Set(words.filter((_, i) => !covered.has(i)))].slice(0, 6);
  const conceptWords = [...new Set(words.filter((_, i) => covered.has(i)))];
  if (concepts.length && conceptWords.length) f.conceptWords = conceptWords;
  if (terms.length) f.terms = terms;

  return { filters: f, understood, salaryTarget };
}

/** Freitext-Vorlieben → Präferenzen (nur erkannte Felder werden überschrieben). */
export function preferencesFromText(text: string, base: Preferences): { prefs: Preferences; understood: string[] } {
  const { filters: f, understood, salaryTarget } = parseQuery(text, { keepCommute: true });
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
