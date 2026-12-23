// Normalisierung: RawJob (Quellenformat) → Job (einheitliches Modell).
// Es werden nur Informationen übernommen, die in der Anzeige stehen. Fehlende
// Angaben bleiben `undefined` / "unknown" und werden im UI als «nicht angegeben» gezeigt.

import type { ContractType, Job, RawJob, RemoteType, Seniority } from "./types.ts";
import { extractConcepts, INDUSTRY_CONCEPTS } from "./taxonomy.ts";
import { findPlace, norm } from "./geo.ts";

export function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

/** HTML → Klartext mit Zeilenumbrüchen; Listenpunkte werden zu "• …". */
export function htmlToText(html: string): string {
  let s = html;
  if (/&lt;\w+/.test(s)) s = decodeEntities(s); // doppelt kodiertes HTML (Greenhouse)
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|ul|ol|li|tr|section)>/gi, "\n")
    .replace(/<(h[1-6])[^>]*>/gi, "\n\n## ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const SECTION_HEADS: { key: "requirements" | "tasks" | "benefits"; re: RegExp }[] = [
  { key: "requirements", re: /(anforderung|ihr profil|dein profil|das bringst du mit|das bringen sie mit|was du mitbringst|was sie mitbringen|qualifikation|requirements|your profile|who you are|what you bring|what we.re looking for|you have|about you|must.have|skills|votre profil|il tuo profilo|voraussetzung)/i },
  { key: "tasks", re: /(aufgaben|ihre aufgabe|deine aufgabe|tätigkeit|das erwartet dich|was dich erwartet|verantwortung|responsibilit|what you.ll do|what you will do|your role|the role|your mission|your tasks|key accountabilities|vos tâches|missions|i tuoi compiti)/i },
  { key: "benefits", re: /(wir bieten|das bieten wir|benefits|was wir bieten|unser angebot|what we offer|perks|why join|we offer|nous offrons|cosa offriamo|deine vorteile|ihre vorteile)/i },
];

/** Zerlegt den Anzeigentext heuristisch in Anforderungen / Aufgaben / Benefits. */
export function splitSections(text: string): { requirements: string[]; tasks: string[]; benefits: string[] } {
  const out = { requirements: [] as string[], tasks: [] as string[], benefits: [] as string[] };
  let current: keyof typeof out | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const isBullet = /^[•\-*–·]/.test(line);
    const isHead = line.startsWith("##") || (!isBullet && line.length < 70 && /[:?]$|^[A-ZÄÖÜ]/.test(line) && !/[.!]$/.test(line));
    if (isHead) {
      const head = SECTION_HEADS.find((h) => h.re.test(line));
      if (head) { current = head.key; continue; }
      if (line.startsWith("##")) current = null;
      continue;
    }
    if (current && isBullet) {
      const item = line.replace(/^[•\-*–·]\s*/, "").trim();
      if (item.length > 3 && out[current].length < 14) out[current].push(item);
    }
  }
  return out;
}

export function detectWorkload(text: string): { min?: number; max?: number } {
  const range = text.match(/(\d{2,3})\s*(?:%|prozent)?\s*(?:-|–|bis|to|\/)\s*(\d{2,3})\s*(?:%|prozent)/i);
  if (range) {
    const a = Number(range[1]), b = Number(range[2]);
    if (a >= 10 && b <= 100 && a <= b) return { min: a, max: b };
  }
  const single = text.match(/(?:pensum|workload|arbeitspensum|taux)[^\d]{0,15}(\d{2,3})\s*%/i) ?? text.match(/\b(100|90|80|70|60|50|40)\s*%/);
  if (single) { const v = Number(single[1]); if (v >= 10 && v <= 100) return { min: v, max: v }; }
  if (/\b(vollzeit|full[- ]?time|temps plein|tempo pieno)\b/i.test(text)) return { min: 100, max: 100 };
  return {};
}

export function detectSeniority(title: string, text: string): Seniority {
  const t = title.toLowerCase();
  if (/\b(praktik|intern\b|internship|stagiaire|trainee|werkstudent|lehrstelle|berufseinstieg|graduate|absolvent)/.test(t)) return "entry";
  if (/\b(junior|jr\.?|associate|einsteiger)\b/.test(t)) return "junior";
  if (/\b(head of|leiter|leiterin|lead\b|principal|director|chief|teamleit|vp\b|manager of)/.test(t)) return "lead";
  if (/\b(senior|sr\.?|expert|experte|staff)\b/.test(t)) return "senior";
  const years = detectMinYears(text);
  if (years !== undefined) return years <= 1 ? "junior" : years <= 4 ? "mid" : "senior";
  if (/(berufseinsteiger|erste berufserfahrung|first professional experience|entry[- ]level|hochschulabsolvent)/i.test(text)) return "junior";
  return "unknown";
}

export function detectMinYears(text: string): number | undefined {
  const m = text.match(/(?:mindestens|min\.|at least|minimum(?: of)?|über|more than)?\s*(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:jahre?n?|years?|ans|anni)\s+(?:\w+\s+){0,3}?(?:berufserfahrung|erfahrung|experience|expérience|esperienza|praxis)/i);
  if (m) { const y = Number(m[1]); if (y > 0 && y < 25) return y; }
  return undefined;
}

export function detectContract(title: string, text: string, hint?: ContractType): ContractType {
  if (hint && hint !== "unknown") return hint;
  const t = `${title}\n${text.slice(0, 1500)}`.toLowerCase();
  if (/\b(praktikum|praktikant|internship|intern\b|stage\b|stagiaire)/.test(t)) return "internship";
  if (/\btrainee/.test(t)) return "trainee";
  if (/\b(befristet|temporär|temporary|fixed[- ]term|contract\b|cdd\b|mutterschaftsvertretung)/.test(t)) return "temporary";
  if (/\b(freelance|freiberuf|contractor)/.test(t)) return "freelance";
  if (/\b(festanstellung|unbefristet|permanent|cdi\b|full[- ]time|vollzeit)/.test(t)) return "permanent";
  return "unknown";
}

export function detectRemote(location: string, text: string, hint?: RemoteType): RemoteType {
  if (hint && hint !== "unknown") return hint;
  const loc = location.toLowerCase();
  if (/\bremote\b|\bhome ?office\b.*100|fully remote|anywhere/.test(loc)) return "remote";
  const t = text.toLowerCase();
  if (/\b(hybrid|homeoffice-anteil|home office möglich|homeoffice möglich|teilweise homeoffice|home-office|days? (?:per week )?(?:in|from) (?:the )?office|mobiles arbeiten|télétravail partiel)/.test(t)) return "hybrid";
  if (/\b(fully remote|100\s*% remote|remote[- ]first|work from anywhere)/.test(t)) return "remote";
  if (/\b(vor ort|on[- ]site only|onsite)\b/.test(t)) return "onsite";
  return "unknown";
}

const LANGS: { name: string; re: RegExp }[] = [
  { name: "Deutsch", re: /\b(deutsch|german|allemand|tedesco|schweizerdeutsch)/i },
  { name: "Englisch", re: /\b(englisch|english|anglais|inglese)/i },
  { name: "Französisch", re: /\b(französisch|french|français|francese)/i },
  { name: "Italienisch", re: /\b(italienisch|italian|italien\b|italiano)/i },
];

export function detectLanguages(text: string): string[] {
  // Nur Sätze werten, die tatsächlich Sprachkenntnisse verlangen.
  const hits = new Set<string>();
  for (const line of text.split(/\n|(?<=[.!?])\s/)) {
    if (!/(kenntnis|sprach|fluent|fliessend|fließend|proficien|verhandlungssicher|muttersprach|native|language|langue|lingua|c1|c2|b2|spoken|written|mündlich|schriftlich)/i.test(line)) continue;
    for (const l of LANGS) if (l.re.test(line)) hits.add(l.name);
  }
  return [...hits];
}

export function detectEducation(text: string): string | undefined {
  if (/\b(phd|doktorat|promotion|dr\.)\b/i.test(text)) return "phd";
  if (/\b(master|msc|m\.sc|mba|lizenziat|eth-abschluss)\b/i.test(text)) return "master";
  if (/\b(bachelor|bsc|b\.sc|fachhochschul|fh-abschluss|hochschulabschluss|university degree|universitätsabschluss|studium|degree in|diplôme universitaire)\b/i.test(text)) return "bachelor";
  if (/\b(höhere fachschule|hf\b|eidg\. diplom|fachausweis|höhere berufsbildung|brevet fédéral)/i.test(text)) return "hf";
  if (/\b(efz|lehre|berufslehre|grundbildung|kv\b|kaufmännische ausbildung|apprenticeship|cfc\b)/i.test(text)) return "apprenticeship";
  return undefined;
}

/** Erkennt Gehaltsangaben nur, wenn Betrag und Währung/Kontext eindeutig sind. */
export function detectSalary(text: string): { min?: number; max?: number; currency?: string; period?: "year" | "month" | "hour" } {
  const num = "(\\d{2,3}(?:['’.,\\s]?\\d{3})|\\d{2,3}\\s?k)";
  const re = new RegExp(`(CHF|EUR|€|USD|\\$|£|GBP)\\s?${num}(?:\\s?(?:-|–|bis|to)\\s?(?:CHF|EUR|€|USD|\\$|£|GBP)?\\s?${num})?`, "i");
  const re2 = new RegExp(`${num}(?:\\s?(?:-|–|bis|to)\\s?${num})?\\s?(CHF|EUR|USD|GBP|Franken)`, "i");
  const parse = (v?: string) => {
    if (!v) return undefined;
    const k = /k$/i.test(v.trim());
    const n = Number(v.replace(/[^\d]/g, ""));
    return k ? n * 1000 : n;
  };
  let cur: string | undefined, a: number | undefined, b: number | undefined;
  const m = text.match(re);
  if (m) { cur = m[1]; a = parse(m[2]); b = parse(m[3]); }
  else { const m2 = text.match(re2); if (m2) { a = parse(m2[1]); b = parse(m2[2]); cur = m2[3]; } }
  if (!a || !cur) return {};
  const currency = /chf|franken/i.test(cur) ? "CHF" : /eur|€/i.test(cur) ? "EUR" : /gbp|£/i.test(cur) ? "GBP" : "USD";
  const period = a < 400 ? "hour" : a < 20000 ? "month" : "year";
  if (period === "hour") return {}; // zu unsicher
  return { min: a, max: b && b >= a ? b : undefined, currency, period };
}

export function detectIndustry(company: string, text: string): string | undefined {
  // Die Branche wird aus der Firmenbeschreibung (Anfang des Textes) abgeleitet.
  const head = `${company}\n${text.slice(0, 900)}`;
  const found = extractConcepts(head).filter((id) => id.startsWith("ind-"));
  return found[0] ? INDUSTRY_CONCEPTS.find((c) => c.id === found[0])?.id : undefined;
}

export function cleanTitle(title: string): string {
  return title
    .replace(/\(?\b[mwfdx](?:\s*[/|]\s*[mwfdx]){1,3}\b\)?/gi, "")
    .replace(/\(\s*(?:all genders|a|gn)\s*\)/gi, "")
    .replace(/\b\d{2,3}\s*(?:-|–)\s*\d{2,3}\s*%|\b\d{2,3}\s*%/g, "")
    .replace(/\s*[|–-]\s*$/g, "").replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").trim();
}

export function hash(s: string): string {
  // FNV-1a 64-bit als Hex – deterministisch in Browser und Deno, kein Krypto-Anspruch.
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}

export function normCompany(name: string): string {
  return norm(name).replace(/\b(ag|sa|gmbh|ltd|inc|llc|se|plc|group|gruppe|holding|schweiz|switzerland|suisse|international)\b\.?/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function fingerprintOf(title: string, company: string, city: string): string {
  const t = norm(cleanTitle(title)).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${normCompany(company)}|${t}|${norm(city)}`;
}

export function normalizeJob(raw: RawJob, now: string): Job {
  const description = raw.descriptionText?.trim() || (raw.descriptionHtml ? htmlToText(raw.descriptionHtml) : "");
  const sections = splitSections(description);
  const place = findPlace(raw.location);
  const remote = detectRemote(raw.location, description, raw.remote);
  const wl = detectWorkload(`${raw.title}\n${description.slice(0, 3000)}`);
  const sal = raw.salaryMin
    ? { min: raw.salaryMin, max: raw.salaryMax, currency: raw.salaryCurrency ?? "CHF", period: (raw.salaryMin < 20000 ? "month" : "year") as "month" | "year" }
    : detectSalary(raw.salaryText ?? description);
  const city = place?.name ?? raw.location.split(/[,(]/)[0].trim();
  const fingerprint = fingerprintOf(raw.title, raw.company, city);
  const skillText = `${raw.title}\n${(raw.tags ?? []).join(", ")}\n${raw.department ?? ""}\n${description}`;
  const skills = extractConcepts(skillText).filter((id) => !id.startsWith("ind-"));
  return {
    id: `j_${hash(fingerprint)}`,
    fingerprint,
    contentHash: hash(`${raw.title}|${description}`),
    title: raw.title.trim(),
    company: raw.company.trim(),
    companyLogo: raw.companyLogo,
    location: raw.location.trim(),
    city,
    canton: place?.canton,
    country: raw.country ?? (place ? "CH" : undefined),
    lat: place?.lat,
    lng: place?.lng,
    remote,
    workloadMin: wl.min,
    workloadMax: wl.max,
    contract: detectContract(raw.title, description, raw.contract),
    seniority: detectSeniority(raw.title, description),
    salaryMin: sal.min,
    salaryMax: sal.max,
    salaryCurrency: sal.currency,
    salaryPeriod: sal.period,
    description,
    requirements: sections.requirements,
    tasks: sections.tasks,
    benefits: sections.benefits,
    languages: detectLanguages(description),
    education: detectEducation(sections.requirements.join("\n") || description),
    industry: detectIndustry(raw.company, description),
    department: raw.department,
    skills,
    minYears: detectMinYears(description),
    publishedAt: raw.publishedAt,
    expiresAt: raw.expiresAt,
    firstSeenAt: now,
    lastCheckedAt: now,
    status: "active",
    sources: [{ sourceId: raw.sourceId, sourceName: raw.sourceName, externalId: raw.externalId, url: raw.url, publishedAt: raw.publishedAt, lastSeenAt: now }],
    isSample: !!raw.isSample,
  };
}
