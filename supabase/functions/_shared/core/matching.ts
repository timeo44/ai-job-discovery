// Erklärbares Job-Matching. Jeder Faktor liefert 0–100 oder `null`, wenn die Anzeige
// dazu nichts aussagt. Unbekannte Faktoren fliessen NICHT in den Score ein (weder
// positiv noch negativ) und werden separat als «nicht angegeben» ausgewiesen.

import type {
  EducationLevel, FactorKey, FactorResult, Importance, Job, LearnedPreferences, MatchResult,
  MatchWeights, Preferences, PrefKey, Profile, RequirementCheck, Seniority,
} from "./types.ts";
import { conceptLabel, coverage, extractConcepts, similarity } from "./taxonomy.ts";
import { estimateCommuteMinutes, findPlace, haversineKm, norm } from "./geo.ts";
import { normCompany } from "./normalize.ts";

const IMPORTANCE_FACTOR: Record<Importance, number> = {
  required: 2.2, very: 1.6, important: 1, optional: 0.5, unimportant: 0, exclusion: 2.2,
};

const EDU_RANK: Record<EducationLevel, number> = { none: 0, apprenticeship: 1, hf: 2, bachelor: 3, master: 4, phd: 5 };
const SENIORITY_RANK: Record<Seniority, number> = { entry: 0, junior: 1, mid: 2, senior: 3, lead: 4, unknown: -1 };
const LEVEL_RANK: Record<string, number> = { a1: 1, a2: 2, b1: 3, b2: 4, c1: 5, c2: 6, muttersprache: 7, native: 7 };

export const FACTOR_LABELS: Record<FactorKey, string> = {
  skills: "Kompetenzen", experience: "Berufserfahrung", education: "Ausbildung", languages: "Sprachen",
  salary: "Gehalt", location: "Standort & Pendelzeit", workload: "Arbeitspensum", remote: "Arbeitsmodell",
  industry: "Branche", interests: "Interessen & Ziele", potential: "Entwicklungspotenzial",
};

export interface ProfileIndex {
  skillConcepts: string[];
  interestConcepts: string[];
  industryConcepts: string[];
  months: number;
  home?: { lat: number; lng: number };
}

/** Einmal pro Profil berechnen und für alle Jobs wiederverwenden. */
export function indexProfile(profile: Profile, prefs: Preferences): ProfileIndex {
  const skillText = [
    ...profile.skills, ...profile.software, ...profile.softSkills, ...profile.keywords, ...profile.certificates,
    ...profile.trainings, ...profile.projects, profile.currentPosition, profile.degree, profile.vocationalTraining,
    ...profile.experience.map((e) => `${e.title} ${e.description ?? ""}`),
    ...profile.education.map((e) => e.degree),
  ].join("\n");
  const interestText = [...profile.interests, profile.careerGoals, ...prefs.titles, ...prefs.activities, prefs.freeText].join("\n");
  const industryText = [...profile.industries, ...prefs.industries].join("\n");
  const months = profile.experience.reduce((s, e) => s + (e.months ?? 0), 0) || Math.round(profile.experienceYears * 12);
  let home = profile.lat !== undefined && profile.lng !== undefined ? { lat: profile.lat, lng: profile.lng } : undefined;
  if (!home) { const pl = findPlace(profile.city); if (pl) home = { lat: pl.lat, lng: pl.lng }; }
  return {
    skillConcepts: extractConcepts(skillText).filter((c) => !c.startsWith("ind-")),
    interestConcepts: extractConcepts(interestText).filter((c) => !c.startsWith("ind-")),
    industryConcepts: extractConcepts(industryText).filter((c) => c.startsWith("ind-")),
    months,
    home,
  };
}

function clamp(n: number): number { return Math.max(0, Math.min(100, Math.round(n))); }

function yearlyChf(job: Job): { min: number; max: number } | null {
  if (!job.salaryMin || (job.salaryCurrency && job.salaryCurrency !== "CHF")) return null;
  const f = job.salaryPeriod === "month" ? 13 : 1;
  return { min: job.salaryMin * f, max: (job.salaryMax ?? job.salaryMin) * f };
}

function langLevel(profile: Profile, language: string): number {
  const l = profile.languages.find((x) => norm(x.language).startsWith(norm(language).slice(0, 4)));
  if (!l) return 0;
  const key = norm(l.level).replace(/[^a-z0-9]/g, "");
  for (const k of Object.keys(LEVEL_RANK)) if (key.includes(k)) return LEVEL_RANK[k];
  return /fliessend|fließend|fluent|verhandlungssicher|sehr gut/.test(norm(l.level)) ? 5 : /gut|good/.test(norm(l.level)) ? 4 : 3;
}

function listMatch(list: string[], text: string): string | undefined {
  const t = norm(text);
  return list.find((x) => x.trim() && t.includes(norm(x)));
}

export interface MatchContext {
  weights: MatchWeights;
  learned?: LearnedPreferences;
  index?: ProfileIndex;
}

export function computeMatch(job: Job, profile: Profile, prefs: Preferences, ctx: MatchContext): MatchResult {
  const idx = ctx.index ?? indexProfile(profile, prefs);
  const imp = (k: PrefKey) => prefs.importance[k] ?? "optional";
  const reasons: string[] = [], weaknesses: string[] = [], unknown: string[] = [];
  const factors: FactorResult[] = [];
  let excluded: string | undefined, capped: string | undefined;
  const failRequired = (k: PrefKey, msg: string) => { if (imp(k) === "required" && !capped) capped = msg; };
  const add = (key: FactorKey, score: number | null, note: string, mult = 1) =>
    factors.push({ key, score: score === null ? null : clamp(score), weight: Math.round((ctx.weights[key] ?? 0) * mult * 10) / 10, note });

  const jobText = `${job.title}\n${job.description}`;

  // --- Ausschlusskriterien --------------------------------------------------
  const exCompany = prefs.excludedCompanies.find((c) => c.trim() && normCompany(job.company).includes(normCompany(c)));
  if (exCompany && imp("excludedCompanies") !== "unimportant") excluded = `Ausgeschlossenes Unternehmen: ${job.company}`;
  if (!excluded && prefs.excludedIndustries.length && imp("excludedIndustries") !== "unimportant") {
    const exInd = extractConcepts(prefs.excludedIndustries.join("\n")).filter((c) => c.startsWith("ind-"));
    const jobInd = extractConcepts(`${job.company}\n${job.description.slice(0, 1200)}`).filter((c) => c.startsWith("ind-"));
    const hit = exInd.find((c) => jobInd.includes(c)) ?? (listMatch(prefs.excludedIndustries, job.description.slice(0, 1200)) ? "x" : undefined);
    if (hit) excluded = `Ausgeschlossene Branche: ${hit === "x" ? prefs.excludedIndustries.join(", ") : conceptLabel(hit)}`;
  }

  // --- Kompetenzen ----------------------------------------------------------
  const hard = job.skills.filter((s) => !["communication", "teamwork", "independent", "analytical", "presentation"].includes(s));
  const soft = job.skills.filter((s) => !hard.includes(s));
  let matchedSkills: string[] = [], missingSkills: string[] = [];
  if (hard.length === 0) {
    add("skills", null, "Die Anzeige nennt keine erkennbaren Fachkompetenzen.");
    unknown.push("Fachliche Anforderungen sind in der Anzeige nicht klar erkennbar.");
  } else {
    const cov = coverage(hard, idx.skillConcepts);
    const softCov = soft.length ? coverage(soft, idx.skillConcepts).ratio : 1;
    matchedSkills = [...cov.exact, ...cov.related].map(conceptLabel);
    missingSkills = cov.missing.map(conceptLabel);
    const s = cov.ratio * 90 + softCov * 10;
    add("skills", s, `${cov.exact.length} von ${hard.length} Kompetenzfeldern direkt abgedeckt, ${cov.related.length} über verwandte Erfahrung.`);
    if (cov.exact.length) reasons.push(`Direkt passende Kompetenzen: ${cov.exact.slice(0, 5).map(conceptLabel).join(", ")}.`);
    if (cov.related.length) reasons.push(`Verwandte Erfahrung deckt ab: ${cov.related.slice(0, 4).map(conceptLabel).join(", ")}.`);
    if (cov.missing.length) weaknesses.push(`Nicht im Profil erkennbar: ${cov.missing.slice(0, 5).map(conceptLabel).join(", ")}.`);
  }

  // --- Berufserfahrung / Stufe ----------------------------------------------
  const years = idx.months / 12;
  const wantedSen = prefs.seniorities;
  if (job.minYears === undefined && job.seniority === "unknown") {
    add("experience", null, "Die Anzeige nennt keine geforderte Erfahrung.");
  } else {
    const need = job.minYears ?? ({ entry: 0, junior: 0.5, mid: 3, senior: 6, lead: 8, unknown: 0 } as Record<Seniority, number>)[job.seniority];
    let s = need <= 0 ? 100 : years >= need ? 100 : Math.max(15, 100 - ((need - years) / need) * 85);
    let note = need <= 0 ? "Keine oder wenig Berufserfahrung verlangt." : `Verlangt ca. ${need} Jahre, vorhanden ${years.toFixed(1).replace(".0", "")} Jahre.`;
    // Deutlich überqualifiziert → leichter Abzug
    if (job.seniority !== "unknown" && SENIORITY_RANK[job.seniority] <= 1 && years > 8) { s = Math.min(s, 70); note += " Die Stufe liegt deutlich unter der vorhandenen Erfahrung."; }
    let mult = 1;
    if (wantedSen.length && job.seniority !== "unknown") {
      mult = Math.max(1, IMPORTANCE_FACTOR[imp("seniority")]);
      if (!wantedSen.includes(job.seniority)) {
        const dist = Math.min(...wantedSen.map((w) => Math.abs(SENIORITY_RANK[w] - SENIORITY_RANK[job.seniority])));
        s = Math.min(s, 80 - dist * 22);
        note += ` Stufe «${SENIORITY_LABEL[job.seniority]}» entspricht nicht der gewünschten Stufe.`;
        weaknesses.push(`Erfahrungsstufe «${SENIORITY_LABEL[job.seniority]}» weicht von deinem Wunsch ab.`);
        failRequired("seniority", "Erfahrungsstufe erfüllt eine zwingende Präferenz nicht");
      }
    }
    add("experience", s, note, mult);
    if (s >= 85) reasons.push(need <= 0 ? "Die Stelle eignet sich für den Berufseinstieg bzw. wenig Erfahrung." : "Deine Berufserfahrung erfüllt die geforderte Dauer.");
    else if (s < 60 && need > years) weaknesses.push(`Verlangt werden ca. ${need} Jahre Erfahrung, dein Profil weist ${years.toFixed(1).replace(".0", "")} aus.`);
  }

  // --- Ausbildung -----------------------------------------------------------
  if (!job.education) add("education", null, "Keine Ausbildungsanforderung genannt.");
  else {
    const need = EDU_RANK[job.education as EducationLevel] ?? 0, have = EDU_RANK[profile.degreeLevel];
    if (profile.degreeLevel === "none" && !profile.degree && !profile.vocationalTraining) add("education", null, "Im Profil ist kein Abschluss hinterlegt.");
    else {
      const s = have >= need ? 100 : have === need - 1 ? 65 : 30;
      add("education", s, `Verlangt: ${EDU_LABEL[job.education as EducationLevel] ?? job.education}. Profil: ${EDU_LABEL[profile.degreeLevel]}.`);
      if (s === 100) reasons.push("Deine Ausbildung erfüllt die Anforderung der Anzeige.");
      else weaknesses.push(`Die Anzeige verlangt ${EDU_LABEL[job.education as EducationLevel] ?? job.education}.`);
    }
  }

  // --- Sprachen -------------------------------------------------------------
  if (!job.languages.length) add("languages", null, "Keine Sprachanforderungen erkannt.");
  else if (!profile.languages.length) add("languages", null, "Im Profil sind keine Sprachen hinterlegt.");
  else {
    const per = job.languages.map((l) => ({ l, lvl: langLevel(profile, l) }));
    const s = per.reduce((sum, x) => sum + (x.lvl >= 5 ? 100 : x.lvl === 4 ? 80 : x.lvl === 3 ? 50 : x.lvl > 0 ? 25 : 0), 0) / per.length;
    add("languages", s, per.map((x) => `${x.l}: ${x.lvl >= 5 ? "erfüllt" : x.lvl >= 3 ? "teilweise" : "fehlt"}`).join(" · "));
    const miss = per.filter((x) => x.lvl < 3).map((x) => x.l);
    if (miss.length) weaknesses.push(`Sprachkenntnisse fehlen oder sind zu tief: ${miss.join(", ")}.`);
    else if (s >= 80) reasons.push(`Sprachanforderungen (${job.languages.join(", ")}) sind erfüllt.`);
  }

  // --- Gehalt ---------------------------------------------------------------
  const sal = yearlyChf(job);
  if (!sal) {
    add("salary", null, job.salaryMin ? `Gehalt in ${job.salaryCurrency} angegeben – nicht mit CHF verglichen.` : "Gehalt nicht veröffentlicht.");
    unknown.push("Das Gehalt ist nicht veröffentlicht.");
  } else if (!prefs.salaryMin && !prefs.salaryTarget) add("salary", null, "Keine Gehaltsvorstellung im Profil.");
  else {
    const min = prefs.salaryMin ?? prefs.salaryTarget!, target = prefs.salaryTarget ?? min;
    let s: number;
    if (sal.max < min) { s = Math.max(0, 55 - ((min - sal.max) / min) * 250); failRequired("salary", "Gehalt liegt unter deinem zwingenden Minimum"); weaknesses.push(`Das Gehalt (bis CHF ${fmt(sal.max)}) liegt unter deinem Minimum von CHF ${fmt(min)}.`); }
    else if (sal.max >= target) { s = 100; reasons.push("Das Gehalt erreicht deine Wunschvorstellung."); }
    else s = 70 + ((sal.max - min) / Math.max(1, target - min)) * 30;
    add("salary", s, `CHF ${fmt(sal.min)}–${fmt(sal.max)} pro Jahr (Angabe der Anzeige).`, IMPORTANCE_FACTOR[imp("salary")]);
  }

  // --- Standort / Pendelzeit ------------------------------------------------
  let distanceKm: number | undefined, commuteMinutes: number | undefined;
  const hasCoords = job.lat !== undefined && job.lng !== undefined;
  if (job.remote === "remote") {
    add("location", 100, "Remote-Stelle – kein Arbeitsweg.", IMPORTANCE_FACTOR[imp("commute")] || 1);
    reasons.push("Remote-Stelle ohne Arbeitsweg.");
  } else if (!hasCoords) {
    add("location", null, `Ort «${job.location}» konnte nicht verortet werden.`);
    unknown.push("Der Arbeitsort konnte nicht eindeutig verortet werden.");
  } else if (!idx.home) add("location", null, "Kein Wohnort im Profil – Pendelzeit nicht berechenbar.");
  else {
    distanceKm = Math.round(haversineKm(idx.home, { lat: job.lat!, lng: job.lng! }) * 10) / 10;
    commuteMinutes = estimateCommuteMinutes(distanceKm);
    const maxMin = prefs.maxCommuteMinutes, maxKm = prefs.maxCommuteKm;
    let s = 100;
    if (maxMin) s = Math.min(s, commuteMinutes <= maxMin ? 100 - (commuteMinutes / maxMin) * 15 : Math.max(0, 70 - ((commuteMinutes - maxMin) / maxMin) * 140));
    if (maxKm) s = Math.min(s, distanceKm <= maxKm ? 100 - (distanceKm / maxKm) * 15 : Math.max(0, 70 - ((distanceKm - maxKm) / maxKm) * 140));
    if (!maxMin && !maxKm) s = commuteMinutes <= 30 ? 100 : commuteMinutes <= 60 ? 80 : commuteMinutes <= 90 ? 55 : 25;
    const over = (maxMin && commuteMinutes > maxMin) || (maxKm && distanceKm > maxKm);
    if (over && prefs.willingToRelocate) s = Math.max(s, 60);
    if (job.remote === "hybrid" && s < 100) s = Math.min(100, s + 10);
    if (over) { weaknesses.push(`Geschätzte Pendelzeit ${commuteMinutes} Min. (${distanceKm} km) liegt über deiner Grenze.`); if (!prefs.willingToRelocate) failRequired("commute", "Pendelzeit überschreitet deine zwingende Grenze"); }
    else reasons.push(`Der Arbeitsort liegt innerhalb deiner Pendelgrenze (ca. ${commuteMinutes} Min., ${distanceKm} km Luftlinie).`);
    add("location", s, `Ca. ${commuteMinutes} Min. geschätzt, ${distanceKm} km Luftlinie.`, IMPORTANCE_FACTOR[imp("commute")] || 1);
  }
  if (prefs.regions.length && job.remote !== "remote") {
    const inRegion = prefs.regions.some((r) => norm(job.location).includes(norm(r)) || (job.canton && (norm(r) === norm(job.canton) || norm(r).includes(norm(job.city ?? "§")))));
    if (inRegion) reasons.push("Die Stelle liegt in einer deiner bevorzugten Regionen.");
    else if (hasCoords || job.canton) failRequired("regions", "Stelle liegt ausserhalb deiner zwingenden Regionen");
  }

  // --- Arbeitspensum --------------------------------------------------------
  if (job.workloadMin === undefined) add("workload", null, "Pensum nicht angegeben.");
  else {
    const jMin = job.workloadMin, jMax = job.workloadMax ?? job.workloadMin;
    const overlap = jMax >= prefs.workloadMin && jMin <= prefs.workloadMax;
    const gap = overlap ? 0 : Math.min(Math.abs(jMin - prefs.workloadMax), Math.abs(jMax - prefs.workloadMin));
    add("workload", overlap ? 100 : Math.max(0, 70 - gap * 3), `Anzeige: ${jMin === jMax ? jMin : `${jMin}–${jMax}`} %, Wunsch: ${prefs.workloadMin}–${prefs.workloadMax} %.`, IMPORTANCE_FACTOR[imp("workload")]);
    if (!overlap) { weaknesses.push(`Pensum ${jMin === jMax ? jMin : `${jMin}–${jMax}`} % passt nicht zu deinem Wunsch (${prefs.workloadMin}–${prefs.workloadMax} %).`); failRequired("workload", "Pensum erfüllt eine zwingende Präferenz nicht"); }
  }

  // --- Arbeitsmodell / Vertragsart ------------------------------------------
  {
    const parts: number[] = []; const notes: string[] = [];
    if (prefs.workModels.length || prefs.homeofficePercent) {
      if (job.remote === "unknown") notes.push("Arbeitsmodell nicht angegeben");
      else {
        const wants = prefs.workModels.length ? prefs.workModels : (prefs.homeofficePercent ?? 0) >= 80 ? ["remote" as const] : ["hybrid" as const, "remote" as const];
        const ok = wants.includes(job.remote);
        parts.push(ok ? 100 : job.remote === "hybrid" || wants.includes("hybrid") ? 55 : 20);
        notes.push(`Modell: ${REMOTE_LABEL[job.remote]}`);
        if (!ok) { weaknesses.push(`Arbeitsmodell «${REMOTE_LABEL[job.remote]}» entspricht nicht deinem Wunsch.`); failRequired("workModel", "Arbeitsmodell erfüllt eine zwingende Präferenz nicht"); failRequired("homeoffice", "Homeoffice-Anteil erfüllt eine zwingende Präferenz nicht"); }
        else if (job.remote !== "onsite") reasons.push(`Arbeitsmodell «${REMOTE_LABEL[job.remote]}» passt zu deinem Wunsch.`);
      }
    }
    if (prefs.contracts.length) {
      if (job.contract === "unknown") notes.push("Vertragsart nicht angegeben");
      else {
        const ok = prefs.contracts.includes(job.contract);
        parts.push(ok ? 100 : 25);
        notes.push(`Vertrag: ${CONTRACT_LABEL[job.contract]}`);
        if (!ok) { weaknesses.push(`Vertragsart «${CONTRACT_LABEL[job.contract]}» entspricht nicht deinem Wunsch.`); failRequired("contract", "Vertragsart erfüllt eine zwingende Präferenz nicht"); }
      }
    }
    if (prefs.wantsFlexibleHours && /(flexible arbeitszeit|gleitzeit|jahresarbeitszeit|flexible working|flexible hours|flexibles arbeiten)/i.test(job.description)) { parts.push(100); reasons.push("Flexible Arbeitszeiten werden in der Anzeige genannt."); }
    add("remote", parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null, notes.join(" · ") || "Keine Präferenz zum Arbeitsmodell hinterlegt.", Math.max(IMPORTANCE_FACTOR[imp("workModel")], IMPORTANCE_FACTOR[imp("contract")]) || 1);
  }

  // --- Branche & Wunschunternehmen -------------------------------------------
  {
    const wish = prefs.companies.find((c) => c.trim() && normCompany(job.company).includes(normCompany(c)));
    const jobInd = job.industry ? [job.industry] : [];
    if (wish) { add("industry", 100, `Wunschunternehmen: ${job.company}.`, Math.max(1, IMPORTANCE_FACTOR[imp("companies")])); reasons.push(`${job.company} ist eines deiner Wunschunternehmen.`); }
    else if (!jobInd.length) add("industry", null, "Branche aus der Anzeige nicht erkennbar.");
    else if (!idx.industryConcepts.length) add("industry", null, "Keine Branchenpräferenz im Profil.");
    else {
      const cov = coverage(jobInd, idx.industryConcepts);
      add("industry", cov.exact.length ? 100 : cov.related.length ? 65 : 30, `Branche: ${conceptLabel(jobInd[0])}.`, IMPORTANCE_FACTOR[imp("industries")]);
      if (cov.exact.length) reasons.push(`Die Branche (${conceptLabel(jobInd[0])}) entspricht deinem Interesse bzw. deiner Erfahrung.`);
      else if (imp("industries") === "required" && !cov.related.length) failRequired("industries", "Branche erfüllt eine zwingende Präferenz nicht");
    }
  }

  // --- Interessen, Wunschtitel, Karriereziele --------------------------------
  {
    const titleConcepts = extractConcepts(job.title).filter((c) => !c.startsWith("ind-"));
    const jobConcepts = titleConcepts.length ? [...new Set([...titleConcepts, ...hard.slice(0, 6)])] : hard;
    const directTitle = listMatch(prefs.titles, job.title);
    if (!idx.interestConcepts.length && !prefs.titles.length) add("interests", null, "Keine Wunschtätigkeiten im Profil hinterlegt.");
    else if (!jobConcepts.length && !directTitle) add("interests", null, "Tätigkeitsfeld der Anzeige nicht erkennbar.");
    else {
      const titleSim = titleConcepts.length ? coverage(titleConcepts, idx.interestConcepts).ratio : 0;
      const bodySim = similarity(jobConcepts, idx.interestConcepts);
      let s = directTitle ? 100 : Math.max(titleSim * 100, titleSim * 60 + bodySim * 40, bodySim * 75);
      let learnedNote = "";
      if (ctx.learned?.enabled) {
        const adj = job.skills.reduce((sum, c) => sum + (ctx.learned!.concepts[c] ?? 0), 0) / Math.max(1, job.skills.length) + (ctx.learned.companies[normCompany(job.company)] ?? 0) * 0.5;
        if (Math.abs(adj) > 0.05) { s += adj * 25; learnedNote = adj > 0 ? " Ähnliche Stellen hast du gespeichert." : " Ähnliche Stellen hast du ausgeblendet."; }
      }
      add("interests", s, (directTitle ? `Titel entspricht deinem Wunsch «${directTitle}».` : `Semantische Nähe zu deinen Wunschtätigkeiten: ${Math.round(Math.max(titleSim, bodySim) * 100)} %.`) + learnedNote, IMPORTANCE_FACTOR[imp("titles")] || 1);
      if (s >= 75) reasons.push(directTitle ? `Die Stellenbezeichnung entspricht deinem Wunsch «${directTitle}».` : "Das Tätigkeitsfeld liegt nahe bei deinen Wunschtätigkeiten, auch wenn die Bezeichnung abweicht.");
      else if (s < 40) weaknesses.push("Das Tätigkeitsfeld hat wenig mit deinen angegebenen Wunschtätigkeiten zu tun.");
    }
  }

  // --- Entwicklungspotenzial -------------------------------------------------
  {
    const devMention = /(weiterbildung|entwicklungsmöglichkeit|karriere|career development|learning|training budget|mentoring|trainee-programm|entwicklungsperspektive|growth opportunit|aufstiegs)/i.test(job.description);
    const stretch = missingSkills.length > 0 && missingSkills.length <= 3 && matchedSkills.length >= 2;
    if (!prefs.wantsTraining && !prefs.wantsDevelopment && !devMention) add("potential", null, "Keine Angaben zu Entwicklungsmöglichkeiten.");
    else {
      const s = (devMention ? 75 : 40) + (stretch ? 25 : 0);
      add("potential", s, devMention ? "Die Anzeige nennt Weiterbildung bzw. Entwicklungsmöglichkeiten." : "Die Anzeige nennt keine Entwicklungsmöglichkeiten.", Math.max(IMPORTANCE_FACTOR[imp("development")], IMPORTANCE_FACTOR[imp("training")], 0.5));
      if (devMention) reasons.push("Die Anzeige nennt Weiterbildungs- oder Entwicklungsmöglichkeiten.");
      if (stretch) reasons.push("Du deckst die Basis ab und kannst dich in wenigen neuen Feldern weiterentwickeln.");
    }
  }

  // --- Gesamtscore -----------------------------------------------------------
  const known = factors.filter((f) => f.score !== null && f.weight > 0);
  const wSum = known.reduce((s, f) => s + f.weight, 0);
  let score = wSum ? known.reduce((s, f) => s + f.score! * f.weight, 0) / wSum : 0;
  // Wenig bekannte Faktoren → Score vorsichtig zur Mitte ziehen statt Scheinpräzision.
  const totalW = factors.reduce((s, f) => s + (ctx.weights[f.key] ?? 0), 0) || 1;
  const knownShare = known.reduce((s, f) => s + (ctx.weights[f.key] ?? 0), 0) / totalW;
  if (knownShare < 0.45) { const k = knownShare / 0.45; score = score * k + 50 * (1 - k); }
  if (capped) score = Math.min(score, 45);
  if (excluded) score = 0;
  score = clamp(score);

  const requirementChecks: RequirementCheck[] = job.requirements.slice(0, 12).map((text) => {
    const cs = extractConcepts(text).filter((c) => !c.startsWith("ind-"));
    if (!cs.length) return { text, status: "unknown" as const };
    const cov = coverage(cs, idx.skillConcepts);
    return { text, status: cov.exact.length === cs.length ? "met" as const : cov.exact.length + cov.related.length > 0 ? "partial" as const : "missing" as const };
  });

  const skillsF = factors.find((f) => f.key === "skills")?.score, expF = factors.find((f) => f.key === "experience")?.score;
  const core = [skillsF, expF].filter((x): x is number => x !== null && x !== undefined);
  const coreAvg = core.length ? core.reduce((a, b) => a + b, 0) / core.length : 50;
  const realism = excluded || capped ? "gering" : coreAvg >= 75 ? "hoch" : coreAvg >= 50 ? "mittel" : "gering";

  return { jobId: job.id, score, factors, reasons, weaknesses, unknown, matchedSkills, missingSkills, requirementChecks, excluded, capped, distanceKm, commuteMinutes, realism };
}

export function computeMatches(jobs: Job[], profile: Profile, prefs: Preferences, weights: MatchWeights, learned?: LearnedPreferences): Record<string, MatchResult> {
  const index = indexProfile(profile, prefs);
  const out: Record<string, MatchResult> = {};
  for (const j of jobs) out[j.id] = computeMatch(j, profile, prefs, { weights, learned, index });
  return out;
}

export function fmt(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "’");
}

export const SENIORITY_LABEL: Record<Seniority, string> = { entry: "Berufseinstieg", junior: "Junior", mid: "Mid-Level", senior: "Senior", lead: "Leitung", unknown: "nicht angegeben" };
export const EDU_LABEL: Record<EducationLevel, string> = { none: "kein Abschluss hinterlegt", apprenticeship: "Berufslehre (EFZ)", hf: "Höhere Berufsbildung (HF)", bachelor: "Bachelor", master: "Master", phd: "Doktorat" };
export const REMOTE_LABEL: Record<string, string> = { onsite: "Vor Ort", hybrid: "Hybrid", remote: "Remote", unknown: "nicht angegeben" };
export const CONTRACT_LABEL: Record<string, string> = { permanent: "Festanstellung", temporary: "Befristet", internship: "Praktikum", trainee: "Trainee-Programm", freelance: "Freelance", unknown: "nicht angegeben" };

/** Farbskala der Marker gemäss Vorgabe. */
export function scoreBand(score: number): "top" | "high" | "mid" | "low" | "none" {
  return score >= 90 ? "top" : score >= 80 ? "high" : score >= 65 ? "mid" : score >= 50 ? "low" : "none";
}

/** Aktualisiert die gelernten Präferenzen nach einer Nutzeraktion. */
export function learnFrom(learned: LearnedPreferences, job: Job, signal: "save" | "hide" | "notInterested" | "apply" | "unsave"): LearnedPreferences {
  const delta = { save: 0.15, apply: 0.25, hide: -0.12, notInterested: -0.2, unsave: -0.08 }[signal];
  const bump = (m: Record<string, number>, k: string, d: number) => { m[k] = Math.max(-1, Math.min(1, Math.round(((m[k] ?? 0) + d) * 100) / 100)); if (m[k] === 0) delete m[k]; };
  const next: LearnedPreferences = { ...learned, concepts: { ...learned.concepts }, companies: { ...learned.companies }, remote: { ...learned.remote } };
  for (const c of job.skills) bump(next.concepts, c, delta);
  bump(next.companies, normCompany(job.company), delta);
  if (job.remote !== "unknown") bump(next.remote, job.remote, delta);
  return next;
}
