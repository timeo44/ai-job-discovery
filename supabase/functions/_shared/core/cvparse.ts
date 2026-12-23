// Regelbasierte Lebenslauf-Analyse (Rückfallebene ohne KI-Dienst).
// Extrahiert nur, was im Text steht; alles wird dem Nutzer zur Prüfung vorgelegt.

import type { EducationEntry, EducationLevel, ExperienceEntry, LanguageSkill, Profile } from "./types.ts";
import { CONCEPT_BY_ID, extractConcepts } from "./taxonomy.ts";
import { findPlace } from "./geo.ts";

export interface ParsedCv {
  name?: string;
  email?: string;
  city?: string;
  postalCode?: string;
  degree?: string;
  degreeLevel?: EducationLevel;
  currentPosition?: string;
  currentEmployer?: string;
  experienceYears?: number;
  experience: ExperienceEntry[];
  education: EducationEntry[];
  trainings: string[];
  certificates: string[];
  skills: string[];
  software: string[];
  languages: LanguageSkill[];
  industries: string[];
  softSkills: string[];
  projects: string[];
  keywords: string[];
  leadership: boolean;
  /** "ki" = vom KI-Dienst extrahiert, "regeln" = lokale Heuristik. */
  method: "ki" | "regeln";
}

const HEADS: { key: string; re: RegExp }[] = [
  { key: "experience", re: /^(berufserfahrung|berufliche (?:erfahrung|stationen|tätigkeit\w*|laufbahn)|berufspraxis|werdegang|arbeitserfahrung|work experience|professional experience|experience|employment(?: history)?|expérience\w*( professionnelle)?|esperienz\w+( professional\w+| lavorativ\w+)?)\s*:?$/i },
  { key: "education", re: /^(ausbildung|aus- und weiterbildung|bildung|bildungsweg|schulbildung|studium|education|formation|formazione|istruzione)\s*:?$/i },
  { key: "training", re: /^(weiterbildung\w*|kurse|fortbildung\w*|training|further education|continuing education|formation continue)\s*:?$/i },
  { key: "certs", re: /^(zertifikate?|zertifizierungen|diplome|certificat\w*|certifications?)\s*:?$/i },
  { key: "skills", re: /^(kenntnisse|kompetenzen|fähigkeiten|fachkompetenzen|skills|it-kenntnisse|edv-kenntnisse|informatikkenntnisse|software\w*|tools|technologien|compétences|competenze|kernkompetenzen)\s*:?$/i },
  { key: "languages", re: /^(sprachen|sprachkenntnisse|languages|langues|lingue)\s*:?$/i },
  { key: "projects", re: /^(projekte|ausgewählte projekte|projects|projets|progetti)\s*:?$/i },
  { key: "other", re: /^(interessen|hobbys?|hobbies|referenzen|references|persönliche(?:s| daten| angaben)?|profil|über mich|about me|kontakt|contact|personal(?:ien)?|zusammenfassung|summary)\s*:?$/i },
];

const MONTHS: Record<string, number> = { jan: 1, feb: 2, "mär": 3, mar: 3, mrz: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
const D = "(?:(\\d{1,2})[./]\\s?|([A-Za-zäÄ]{3,9})\\.?\\s+)?((?:19|20)\\d{2})";
const RANGE = new RegExp(`${D}\\s*(?:-|–|—|bis|to)\\s*(?:${D}|(heute|aktuell|present|now|today|laufend|current|dato|jetzt))`, "i");

function ym(m1?: string, m2?: string, y?: string): string | undefined {
  if (!y) return undefined;
  const month = m1 ? Number(m1) : m2 ? MONTHS[m2.toLowerCase().slice(0, 3)] : undefined;
  return `${y}-${String(month && month >= 1 && month <= 12 ? month : 1).padStart(2, "0")}`;
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number), [ty, tm] = to.split("-").map(Number);
  return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
}

const TOOL_WORDS = /\b(sap(?: s\/4hana)?|abacus|excel|word|powerpoint|outlook|ms office|microsoft 365|power ?bi|tableau|qlik\w*|sql|python|java(?:script)?|typescript|c#|\.net|jira|confluence|visio|signavio|camunda|salesforce|hubspot|servicenow|sharepoint|teams|figma|miro|git(?:hub|lab)?|docker|kubernetes|aws|azure|vba|power automate|uipath|dynamics 365|navision|adobe \w+|photoshop|indesign|matlab|spss|stata|react|angular|node\.js|html|css|linux|notion|asana|trello|ms project)\b/gi;

const uniq = <T,>(a: T[]) => [...new Set(a)];
let seq = 0;
const id = () => `e${Date.now().toString(36)}${(seq++).toString(36)}`;

export function parseCv(text: string, today = new Date()): ParsedCv {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const nonEmpty = lines.filter(Boolean);
  const out: ParsedCv = { experience: [], education: [], trainings: [], certificates: [], skills: [], software: [], languages: [], industries: [], softSkills: [], projects: [], keywords: [], leadership: false, method: "regeln" };

  // Kontakt
  out.email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  // PLZ + Ort: bevorzugt ein Treffer mit bekanntem Schweizer Ort; Jahreszahlen (z. B. «2025 Berufsausbildung») zählen nicht.
  const plzHits = [...text.matchAll(/\b(?:CH[- ])?([1-9]\d{3})\s+([A-ZÄÖÜ][\p{L}.\- ]{2,30})/gu)];
  const known = plzHits.find((m) => findPlace(m[2]));
  const plz = known ?? plzHits.find((m) => !/^(19|20)\d\d$/.test(m[1]));
  if (plz) { out.postalCode = plz[1]; out.city = findPlace(plz[2])?.name ?? plz[2].trim().split(/\s{2,}|,/)[0]; }
  const nameLine = nonEmpty.slice(0, 6).find((l) => /^[\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){1,3}$/u.test(l) && !/lebenslauf|curriculum|resume|cv/i.test(l));
  if (nameLine) out.name = nameLine;

  // Abschnitte
  const sections: Record<string, string[]> = {};
  let cur = "head";
  for (const l of lines) {
    const plain = l.replace(/^[#•\-–\s]+/, "");
    const h = plain.length < 45 ? HEADS.find((x) => x.re.test(plain)) : undefined;
    if (h) { cur = h.key; continue; }
    (sections[cur] ??= []).push(l);
  }

  const nowYm = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const parseEntries = (block: string[]) => {
    const entries: { from?: string; to?: string; current: boolean; lines: string[] }[] = [];
    for (const l of block) {
      if (!l) continue;
      const m = l.match(RANGE);
      if (m) {
        const from = ym(m[1], m[2], m[3]);
        const current = !!m[7];
        const to = current ? nowYm : ym(m[4], m[5], m[6]);
        const restLine = l.replace(m[0], "").replace(/^[\s|,:–-]+|[\s|,:–-]+$/g, "");
        entries.push({ from, to, current, lines: restLine ? [restLine] : [] });
      } else if (entries.length) entries[entries.length - 1].lines.push(l);
    }
    return entries;
  };

  for (const e of parseEntries(sections.experience ?? [])) {
    const head = e.lines.filter((l) => !/^[•\-*–]/.test(l)).slice(0, 2);
    const first = head[0] ?? "";
    const parts = first.split(/\s+(?:bei|at|@|chez|presso)\s+|\s*[|,–]\s+/);
    const title = parts[0]?.trim() ?? "";
    const employer = (parts[1] ?? head[1] ?? "").trim();
    const description = e.lines.slice(head.length > 1 && !parts[1] ? 2 : 1).map((l) => l.replace(/^[•\-*–]\s*/, "")).join(" ").slice(0, 600);
    if (!title) continue;
    out.experience.push({ id: id(), title, employer, from: e.from, to: e.current ? undefined : e.to, months: e.from && e.to ? monthsBetween(e.from, e.to) : undefined, description, leadership: /(führung|teamleit|leitung von|leadership|team lead|disziplinarisch|personalverantwortung)/i.test(`${title} ${description}`) });
  }
  for (const e of parseEntries(sections.education ?? [])) {
    const first = e.lines[0] ?? "";
    const parts = first.split(/\s*[|,–]\s+/);
    if (!first) continue;
    out.education.push({ id: id(), degree: parts[0].trim(), institution: (parts[1] ?? e.lines[1] ?? "").trim(), from: e.from, to: e.to });
  }

  const listItems = (block?: string[]) => uniq((block ?? []).flatMap((l) => l.replace(/^[•\-*–]\s*/, "").split(/\s*[;|•]\s*|,\s+(?![^()]*\))/)).map((s) => s.replace(RANGE, "").replace(/^[\s:–-]+|[\s:–-]+$/g, "").trim()).filter((s) => s.length > 1 && s.length < 90));
  out.trainings = listItems(sections.training).slice(0, 20);
  out.certificates = uniq([...listItems(sections.certs), ...(text.match(/\b(?:IREB|CPRE|PMP|IPMA(?: Level [A-D])?|PRINCE2|HERMES|ITIL(?: v?\d)?|Scrum Master|PSM ?I{0,2}|CSM|SAFe \w+|ISTQB|CFA|CAS [\p{L}& ]{3,40}|MAS [\p{L}& ]{3,40}|SVEB|Six Sigma \w+ Belt)\b/giu) ?? [])]).filter((c, _i, all) => !all.some((o) => o !== c && o.toLowerCase().includes(c.toLowerCase()))).slice(0, 20);
  out.projects = listItems(sections.projects).slice(0, 12);

  // Sprachen
  const langRe = /(Deutsch|Englisch|Französisch|Italienisch|Spanisch|Portugiesisch|Schweizerdeutsch|German|English|French|Italian|Spanish|Portuguese|Rätoromanisch|Russisch|Türkisch|Albanisch|Serbisch|Kroatisch|Niederländisch|Chinesisch|Arabisch)\s*[:\-–(]?\s*((?:Muttersprache|native(?: speaker)?|verhandlungssicher|fliessend|fließend|fluent|sehr gute? Kenntnisse|gute? Kenntnisse|Grundkenntnisse|basic|[ABC][12](?:\s*[-/]\s*[ABC][12])?)(?:\s*\(?[ABC][12]\)?)?)?/gi;
  const langBlock = (sections.languages ?? []).join("\n") || text;
  const seen = new Set<string>();
  for (const m of langBlock.matchAll(langRe)) {
    const map: Record<string, string> = { german: "Deutsch", english: "Englisch", french: "Französisch", italian: "Italienisch", spanish: "Spanisch", portuguese: "Portugiesisch" };
    const language = map[m[1].toLowerCase()] ?? m[1];
    if (seen.has(language) || (!sections.languages && !m[2])) continue;
    seen.add(language);
    out.languages.push({ language, level: (m[2] ?? "").replace(/[()]/g, "").trim() });
  }

  // Kompetenzen
  const concepts = extractConcepts(text);
  const label = (c: string) => CONCEPT_BY_ID[c].label;
  out.software = uniq((text.match(TOOL_WORDS) ?? []).map((s) => s.replace(/\s+/g, " ").trim()).map((s) => s.length <= 4 ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1))).slice(0, 30);
  out.skills = uniq([...listItems(sections.skills).filter((s) => !TOOL_WORDS.test(s) && s.split(" ").length <= 5), ...concepts.filter((c) => ["field", "method"].includes(CONCEPT_BY_ID[c].category)).map(label)]).slice(0, 30);
  TOOL_WORDS.lastIndex = 0;
  out.softSkills = concepts.filter((c) => CONCEPT_BY_ID[c].category === "soft").map(label);
  out.industries = concepts.filter((c) => c.startsWith("ind-")).map(label).slice(0, 6);
  out.keywords = concepts.map(label);
  out.leadership = out.experience.some((e) => e.leadership) || /(führungserfahrung|personalverantwortung|disziplinarische führung)/i.test(text);

  // Abgeleitete Felder
  const sorted = [...out.experience].sort((a, b) => (b.from ?? "").localeCompare(a.from ?? ""));
  const current = sorted.find((e) => !e.to) ?? sorted[0];
  if (current) { out.currentPosition = current.title; out.currentEmployer = current.employer; }
  const months = out.experience.reduce((s, e) => s + (e.months ?? 0), 0);
  if (months) out.experienceYears = Math.round((months / 12) * 10) / 10;
  const eduText = [...out.education.map((e) => e.degree), ...(sections.education ?? [])].join("\n");
  const level: [EducationLevel, RegExp][] = [
    ["phd", /\b(phd|doktorat|dr\. ?[a-z]+\.|promotion)\b/i], ["master", /\b(master|msc|m\.sc|m\.a\.|mba|lizenziat)\b/i],
    ["bachelor", /\b(bachelor|bsc|b\.sc|b\.a\.)\b/i], ["hf", /\b(hf\b|höhere fachschule|eidg\. dipl|fachausweis|techniker)/i],
    ["apprenticeship", /\b(efz|lehre|kauffrau|kaufmann|berufsmatur|grundbildung|cfc)\b/i],
  ];
  out.degreeLevel = level.find(([, re]) => re.test(eduText))?.[0];
  out.degree = out.education[0]?.degree;
  return out;
}

/** Überträgt geprüfte CV-Daten ins Profil; bestehende Angaben werden ergänzt, nicht verworfen. */
export function applyParsedCv(profile: Profile, cv: ParsedCv): Profile {
  const merge = (a: string[], b: string[]) => { const seen = new Set(a.map((x) => x.toLowerCase())); return [...a, ...b.filter((x) => x && !seen.has(x.toLowerCase()))]; };
  return {
    ...profile,
    name: profile.name || cv.name || "", email: profile.email || cv.email,
    city: profile.city || cv.city || "", postalCode: profile.postalCode || cv.postalCode || "",
    degree: cv.degree || profile.degree, degreeLevel: cv.degreeLevel ?? profile.degreeLevel,
    currentPosition: cv.currentPosition || profile.currentPosition, currentEmployer: cv.currentEmployer || profile.currentEmployer,
    experienceYears: cv.experienceYears ?? profile.experienceYears,
    experience: cv.experience.length ? cv.experience : profile.experience,
    education: cv.education.length ? cv.education : profile.education,
    trainings: merge(profile.trainings, cv.trainings), certificates: merge(profile.certificates, cv.certificates),
    skills: merge(profile.skills, cv.skills), software: merge(profile.software, cv.software),
    languages: cv.languages.length ? cv.languages : profile.languages,
    industries: merge(profile.industries, cv.industries), softSkills: merge(profile.softSkills, cv.softSkills),
    projects: merge(profile.projects, cv.projects), keywords: merge(profile.keywords, cv.keywords),
  };
}
