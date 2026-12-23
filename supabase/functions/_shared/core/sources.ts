// Quellen-Registry. Jede Jobquelle ist ein eigenständiger Adapter mit einheitlicher
// Schnittstelle. Neue Plattform hinzufügen = neuen Adapter schreiben und in ADAPTERS
// eintragen (siehe README «Weitere Jobplattformen integrieren»).
//
// Grundsatz: Es werden ausschliesslich offizielle APIs und öffentliche, für die
// maschinelle Nutzung vorgesehene Feeds abgefragt. Plattformen ohne solche
// Schnittstelle (LinkedIn, Indeed, jobs.ch …) werden NICHT gescrapt, sondern als
// «nur Link» geführt: Die App öffnet dort eine vorbereitete Suche im Browser.

import type { RawJob, RemoteType } from "./types.ts";
import { isSwissLocation } from "./geo.ts";

export type SourceKind = "public-api" | "company-feed" | "keyed-api" | "link-only";

export interface SourceConfig {
  /** Board-Tokens / Firmenkennungen für ATS-Feeds. */
  greenhouse: string[];
  lever: string[];
  smartrecruiters: string[];
  personio: string[];
  enabled: Record<string, boolean>;
  /** Nur serverseitig gesetzt (Edge Function Secrets) – nie im Frontend. */
  secrets?: { adzunaAppId?: string; adzunaAppKey?: string; joobleKey?: string };
  /** Suchbegriffe für schlüsselwortbasierte APIs (Adzuna, Jooble). */
  keywords: string[];
  /** Stellen ausserhalb der Schweiz behalten, wenn sie remote sind. */
  includeRemoteAbroad: boolean;
}

export const DEFAULT_SOURCE_CONFIG: SourceConfig = {
  greenhouse: ["scandit", "onrunning", "proton", "ledgy"],
  lever: ["swissborg"],
  smartrecruiters: [],
  personio: [],
  enabled: { greenhouse: true, lever: true, smartrecruiters: true, personio: true, arbeitnow: true, remotive: false, adzuna: true, jooble: true },
  keywords: [],
  includeRemoteAbroad: true,
};

export interface FetchContext {
  config: SourceConfig;
  fetch: typeof fetch;
  /** true im Browser: Adapter ohne CORS-Freigabe oder mit Geheimnissen werden übersprungen. */
  browser: boolean;
}

export interface SourceAdapter {
  id: string;
  name: string;
  kind: SourceKind;
  homepage: string;
  /** Hinweis zu Nutzungsbedingungen / Zugang. */
  note: string;
  browserCapable?: boolean;
  /** Prüft, ob der Adapter konfiguriert ist (Schlüssel, Firmenliste …). */
  ready?: (ctx: FetchContext) => string | true;
  fetchJobs?: (ctx: FetchContext) => Promise<RawJob[]>;
  /** Für «nur Link»-Quellen: vorbereitete Suche auf der Plattform. */
  searchUrl?: (query: string, location: string) => string;
}

async function getJson(ctx: FetchContext, url: string, init?: RequestInit): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await ctx.fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

const keep = (ctx: FetchContext, location: string, country: string | undefined, remote: boolean) =>
  isSwissLocation(location, country) || (remote && ctx.config.includeRemoteAbroad && /(europe|emea|worldwide|anywhere|global|dach|schweiz|switzerland|remote$)/i.test(location));

async function perCompany(tokens: string[], fn: (t: string) => Promise<RawJob[]>): Promise<RawJob[]> {
  const res = await Promise.allSettled(tokens.map(fn));
  const ok = res.filter((r): r is PromiseFulfilledResult<RawJob[]> => r.status === "fulfilled");
  if (!ok.length && res.length) throw new Error((res[0] as PromiseRejectedResult).reason?.message ?? "Abruf fehlgeschlagen");
  return ok.flatMap((r) => r.value);
}

const greenhouse: SourceAdapter = {
  id: "greenhouse", name: "Karriereseiten (Greenhouse)", kind: "company-feed", homepage: "https://developers.greenhouse.io/job-board.html",
  note: "Öffentliche Job-Board-API der jeweiligen Firma. Firmen-Tokens in den Einstellungen pflegen.", browserCapable: true,
  ready: (ctx) => ctx.config.greenhouse.length ? true : "Keine Firmen hinterlegt",
  fetchJobs: (ctx) => perCompany(ctx.config.greenhouse, async (token) => {
    const data = await getJson(ctx, `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`);
    return (data.jobs ?? []).filter((j: any) => keep(ctx, j.location?.name ?? "", undefined, /remote/i.test(j.location?.name ?? ""))).map((j: any): RawJob => ({
      sourceId: "greenhouse", sourceName: `${j.company_name ?? token} Karriereseite`, externalId: `${token}:${j.id}`, url: j.absolute_url,
      title: j.title, company: j.company_name ?? token, location: j.location?.name ?? "", descriptionHtml: j.content ?? "",
      publishedAt: j.first_published ?? j.updated_at, expiresAt: j.application_deadline ?? undefined,
      department: (j.departments ?? []).map((d: any) => d.name).join(", ") || undefined,
    }));
  }),
};

const lever: SourceAdapter = {
  id: "lever", name: "Karriereseiten (Lever)", kind: "company-feed", homepage: "https://github.com/lever/postings-api",
  note: "Öffentliche Postings-API der jeweiligen Firma.", browserCapable: true,
  ready: (ctx) => ctx.config.lever.length ? true : "Keine Firmen hinterlegt",
  fetchJobs: (ctx) => perCompany(ctx.config.lever, async (token) => {
    const data = await getJson(ctx, `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`);
    return (data as any[]).filter((j) => j.country === "CH" || keep(ctx, j.categories?.location ?? "", j.country, j.workplaceType === "remote")).map((j): RawJob => {
      const lists = (j.lists ?? []).map((l: any) => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join("");
      return {
        sourceId: "lever", sourceName: `${token} Karriereseite`, externalId: `${token}:${j.id}`, url: j.hostedUrl,
        title: j.text, company: token.charAt(0).toUpperCase() + token.slice(1), location: j.categories?.location ?? "", country: j.country,
        descriptionHtml: `${j.description ?? ""}${lists}${j.additional ?? ""}`,
        remote: (j.workplaceType === "remote" ? "remote" : j.workplaceType === "hybrid" ? "hybrid" : j.workplaceType === "on-site" ? "onsite" : "unknown") as RemoteType,
        contract: /intern/i.test(j.categories?.commitment ?? "") ? "internship" : /full|permanent/i.test(j.categories?.commitment ?? "") ? "permanent" : "unknown",
        publishedAt: j.createdAt ? new Date(Number(j.createdAt)).toISOString() : undefined,
        department: j.categories?.team,
        salaryMin: j.salaryRange?.min, salaryMax: j.salaryRange?.max, salaryCurrency: j.salaryRange?.currency,
      };
    });
  }),
};

const smartrecruiters: SourceAdapter = {
  id: "smartrecruiters", name: "Karriereseiten (SmartRecruiters)", kind: "company-feed", homepage: "https://developers.smartrecruiters.com/docs/posting-api",
  note: "Öffentliche Posting-API. Firmenkennungen in den Einstellungen pflegen.", browserCapable: true,
  ready: (ctx) => ctx.config.smartrecruiters.length ? true : "Keine Firmen hinterlegt",
  fetchJobs: (ctx) => perCompany(ctx.config.smartrecruiters, async (company) => {
    const list = await getJson(ctx, `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings?country=ch&limit=100`);
    const items: any[] = list.content ?? [];
    const details = await Promise.allSettled(items.slice(0, 60).map((p) => getJson(ctx, `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings/${p.id}`)));
    return items.slice(0, 60).map((p, i): RawJob => {
      const d = details[i].status === "fulfilled" ? (details[i] as PromiseFulfilledResult<any>).value : undefined;
      const sec = d?.jobAd?.sections ?? {};
      const html = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"].map((k) => sec[k] ? `<h3>${sec[k].title}</h3>${sec[k].text}` : "").join("");
      return {
        sourceId: "smartrecruiters", sourceName: `${p.company?.name ?? company} Karriereseite`, externalId: `${company}:${p.id}`,
        url: d?.postingUrl ?? `https://jobs.smartrecruiters.com/${company}/${p.id}`,
        title: p.name, company: p.company?.name ?? company, location: [p.location?.city, p.location?.region].filter(Boolean).join(", "), country: p.location?.country,
        descriptionHtml: html, remote: p.location?.remote ? "remote" : "unknown", publishedAt: p.releasedDate, department: p.department?.label,
      };
    });
  }),
};

const personio: SourceAdapter = {
  id: "personio", name: "Karriereseiten (Personio)", kind: "company-feed", homepage: "https://developer.personio.de/docs/retrieving-open-job-positions",
  note: "Öffentlicher XML-Feed der Firma (nur serverseitig abrufbar).", browserCapable: false,
  ready: (ctx) => ctx.config.personio.length ? true : "Keine Firmen hinterlegt",
  fetchJobs: (ctx) => perCompany(ctx.config.personio, async (sub) => {
    const res = await ctx.fetch(`https://${encodeURIComponent(sub)}.jobs.personio.de/xml?language=de`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const tag = (s: string, t: string) => (s.match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) ?? [])[1]?.trim() ?? "";
    return [...xml.matchAll(/<position>([\s\S]*?)<\/position>/g)].map((m): RawJob => {
      const pos = m[1];
      const desc = [...pos.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map((d) => `<h3>${tag(d[1], "name")}</h3>${tag(d[1], "value")}`).join("");
      return {
        sourceId: "personio", sourceName: `${sub} Karriereseite`, externalId: `${sub}:${tag(pos, "id")}`, url: `https://${sub}.jobs.personio.de/job/${tag(pos, "id")}`,
        title: tag(pos, "name"), company: tag(pos, "subcompany") || sub, location: tag(pos, "office"), descriptionHtml: desc,
        contract: /intern|praktik/i.test(tag(pos, "employmentType")) ? "internship" : /permanent/i.test(tag(pos, "employmentType")) ? "permanent" : "unknown",
        publishedAt: tag(pos, "createdAt") || undefined, department: tag(pos, "department") || undefined,
      };
    }).filter((j) => keep(ctx, j.location, undefined, false));
  }),
};

const arbeitnow: SourceAdapter = {
  id: "arbeitnow", name: "Arbeitnow", kind: "public-api", homepage: "https://www.arbeitnow.com/blog/job-board-api",
  note: "Kostenlose öffentliche API (Schwerpunkt DACH). Bedingung: Rückverlinkung auf Arbeitnow – erfolgt über den Originallink.", browserCapable: true,
  fetchJobs: async (ctx) => {
    const pages = await Promise.allSettled([1, 2].map((p) => getJson(ctx, `https://www.arbeitnow.com/api/job-board-api?page=${p}`)));
    if (pages[0].status === "rejected") throw new Error(pages[0].reason?.message ?? "Abruf fehlgeschlagen");
    return pages.flatMap((p) => p.status === "fulfilled" ? p.value.data ?? [] : []).filter((j: any) => isSwissLocation(j.location ?? "")).map((j: any): RawJob => ({
      sourceId: "arbeitnow", sourceName: "Arbeitnow", externalId: j.slug, url: j.url, title: j.title, company: j.company_name, location: j.location,
      descriptionHtml: j.description, remote: j.remote ? "remote" : "unknown", tags: j.tags,
      publishedAt: j.created_at ? new Date(j.created_at * 1000).toISOString() : undefined,
    }));
  },
};

const remotive: SourceAdapter = {
  id: "remotive", name: "Remotive (Remote-Stellen)", kind: "public-api", homepage: "https://remotive.com/api-documentation",
  note: "Öffentliche API für Remote-Stellen. Bedingungen: Quelle nennen und verlinken, höchstens wenige Abrufe pro Tag.", browserCapable: true,
  fetchJobs: async (ctx) => {
    const data = await getJson(ctx, "https://remotive.com/api/remote-jobs?limit=150");
    return (data.jobs ?? []).filter((j: any) => /(europe|emea|worldwide|switzerland|anywhere|dach)/i.test(j.candidate_required_location ?? "")).map((j: any): RawJob => ({
      sourceId: "remotive", sourceName: "Remotive", externalId: String(j.id), url: j.url, title: j.title, company: j.company_name, companyLogo: j.company_logo,
      location: `Remote (${j.candidate_required_location})`, descriptionHtml: j.description, remote: "remote", tags: j.tags, salaryText: j.salary || undefined,
      contract: j.job_type === "full_time" ? "permanent" : j.job_type === "internship" ? "internship" : j.job_type === "contract" ? "temporary" : "unknown",
      publishedAt: j.publication_date ? new Date(j.publication_date).toISOString() : undefined,
    }));
  },
};

const adzuna: SourceAdapter = {
  id: "adzuna", name: "Adzuna Schweiz", kind: "keyed-api", homepage: "https://developer.adzuna.com/",
  note: "Offizielle API (kostenloser Schlüssel). Aggregiert viele Schweizer Stellenbörsen. Schlüssel nur serverseitig (ADZUNA_APP_ID / ADZUNA_APP_KEY).", browserCapable: false,
  ready: (ctx) => ctx.config.secrets?.adzunaAppId && ctx.config.secrets?.adzunaAppKey ? (ctx.config.keywords.length ? true : "Keine Suchbegriffe (Wunschtitel im Profil hinterlegen)") : "API-Schlüssel fehlt (ADZUNA_APP_ID, ADZUNA_APP_KEY)",
  fetchJobs: async (ctx) => {
    const { adzunaAppId, adzunaAppKey } = ctx.config.secrets!;
    const res = await Promise.allSettled(ctx.config.keywords.slice(0, 8).map((kw) =>
      getJson(ctx, `https://api.adzuna.com/v1/api/jobs/ch/search/1?app_id=${adzunaAppId}&app_key=${adzunaAppKey}&results_per_page=50&max_days_old=30&what=${encodeURIComponent(kw)}&content-type=application/json`)));
    if (res.every((r) => r.status === "rejected")) throw new Error((res[0] as PromiseRejectedResult).reason?.message ?? "Abruf fehlgeschlagen");
    return res.flatMap((r) => r.status === "fulfilled" ? r.value.results ?? [] : []).map((j: any): RawJob => ({
      sourceId: "adzuna", sourceName: "Adzuna", externalId: String(j.id), url: j.redirect_url, title: (j.title ?? "").replace(/<[^>]+>/g, ""),
      company: j.company?.display_name ?? "Unbekannt", location: j.location?.display_name ?? "", country: "CH", descriptionText: (j.description ?? "").replace(/<[^>]+>/g, ""),
      contract: j.contract_type === "permanent" ? "permanent" : j.contract_type === "contract" ? "temporary" : "unknown",
      // Adzuna liefert teils geschätzte Gehälter – diese werden verworfen, nur echte Angaben zählen.
      salaryMin: j.salary_is_predicted === "1" ? undefined : j.salary_min, salaryMax: j.salary_is_predicted === "1" ? undefined : j.salary_max, salaryCurrency: "CHF",
      publishedAt: j.created,
    }));
  },
};

const jooble: SourceAdapter = {
  id: "jooble", name: "Jooble", kind: "keyed-api", homepage: "https://jooble.org/api/about",
  note: "Offizielle API (kostenloser Schlüssel auf Anfrage). Schlüssel nur serverseitig (JOOBLE_API_KEY).", browserCapable: false,
  ready: (ctx) => ctx.config.secrets?.joobleKey ? (ctx.config.keywords.length ? true : "Keine Suchbegriffe (Wunschtitel im Profil hinterlegen)") : "API-Schlüssel fehlt (JOOBLE_API_KEY)",
  fetchJobs: async (ctx) => {
    const res = await Promise.allSettled(ctx.config.keywords.slice(0, 6).map((kw) =>
      getJson(ctx, `https://ch.jooble.org/api/${ctx.config.secrets!.joobleKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords: kw, location: "Schweiz" }) })));
    if (res.every((r) => r.status === "rejected")) throw new Error((res[0] as PromiseRejectedResult).reason?.message ?? "Abruf fehlgeschlagen");
    return res.flatMap((r) => r.status === "fulfilled" ? r.value.jobs ?? [] : []).map((j: any): RawJob => ({
      sourceId: "jooble", sourceName: `Jooble${j.source ? ` (${j.source})` : ""}`, externalId: String(j.id), url: j.link, title: j.title, company: j.company || "Unbekannt",
      location: j.location ?? "", country: "CH", descriptionHtml: j.snippet ?? "", salaryText: j.salary || undefined, publishedAt: j.updated,
    }));
  },
};

const q = encodeURIComponent;
const link = (id: string, name: string, homepage: string, note: string, searchUrl: SourceAdapter["searchUrl"]): SourceAdapter =>
  ({ id, name, kind: "link-only", homepage, note, searchUrl });

const NO_API = "Keine öffentliche API; automatisiertes Auslesen ist laut Nutzungsbedingungen nicht gestattet. Die App öffnet die Suche direkt auf der Plattform.";

export const ADAPTERS: SourceAdapter[] = [
  greenhouse, lever, smartrecruiters, personio, arbeitnow, remotive, adzuna, jooble,
  link("linkedin", "LinkedIn Jobs", "https://www.linkedin.com/jobs/", NO_API, (s, l) => `https://www.linkedin.com/jobs/search/?keywords=${q(s)}&location=${q(l || "Schweiz")}`),
  link("indeed", "Indeed", "https://ch.indeed.com/", NO_API, (s, l) => `https://ch.indeed.com/jobs?q=${q(s)}&l=${q(l)}`),
  link("jobsch", "jobs.ch", "https://www.jobs.ch/", NO_API, (s, l) => `https://www.jobs.ch/de/stellenangebote/?term=${q(s)}${l ? `&location=${q(l)}` : ""}`),
  link("jobup", "jobup.ch", "https://www.jobup.ch/", NO_API, (s, l) => `https://www.jobup.ch/de/jobs/?term=${q(s)}${l ? `&location=${q(l)}` : ""}`),
  link("jobscout24", "JobScout24", "https://www.jobscout24.ch/", NO_API, (s) => `https://www.jobscout24.ch/de/jobs/?keywords=${q(s)}`),
  link("google", "Google for Jobs", "https://www.google.com/search?q=jobs&ibp=htl;jobs", "Google bietet keine Such-API für Stellen an. Die App öffnet die Google-Jobsuche.", (s, l) => `https://www.google.com/search?q=${q(`${s} Jobs ${l || "Schweiz"}`)}&ibp=htl;jobs`),
  link("glassdoor", "Glassdoor", "https://www.glassdoor.ch/", NO_API, (s) => `https://www.glassdoor.ch/Job/jobs.htm?sc.keyword=${q(s)}`),
  link("jobsadmin", "jobs.admin.ch (Bund)", "https://www.jobs.admin.ch/", "Stellenportal der Bundesverwaltung, keine dokumentierte öffentliche API.", () => "https://www.jobs.admin.ch/"),
  link("ostjob", "ostjob.ch", "https://www.ostjob.ch/", NO_API, () => "https://www.ostjob.ch/"),
  link("jobwinner", "Jobwinner", "https://www.jobwinner.ch/", NO_API, () => "https://www.jobwinner.ch/"),
  link("michaelpage", "Michael Page", "https://www.michaelpage.ch/", NO_API, (s) => `https://www.michaelpage.ch/jobs/${q(s)}`),
  link("adecco", "Adecco", "https://www.adecco.ch/", NO_API, () => "https://www.adecco.ch/de-ch/jobs"),
  link("randstad", "Randstad", "https://www.randstad.ch/", NO_API, () => "https://www.randstad.ch/de/jobs/"),
  link("manpower", "Manpower", "https://www.manpower.ch/", NO_API, () => "https://www.manpower.ch/de/stellenangebote"),
  link("swissdevjobs", "SwissDevJobs", "https://swissdevjobs.ch/", NO_API, () => "https://swissdevjobs.ch/"),
  link("jobroom", "Job-Room (arbeit.swiss)", "https://www.job-room.ch/", "Die Job-Room-API des SECO ist nur für registrierte Partner zugänglich (Zugang beim SECO beantragen). Bis dahin: Suche im Portal.", () => "https://www.job-room.ch/job-search"),
];

export const ADAPTER_BY_ID: Record<string, SourceAdapter> = Object.fromEntries(ADAPTERS.map((a) => [a.id, a]));

export interface SourceRunResult { id: string; name: string; status: "ok" | "error" | "skipped"; count: number; message?: string; ranAt: string }

/**
 * Fragt alle aktivierten Quellen parallel ab. Fällt eine Quelle aus, laufen die
 * übrigen weiter; der Fehler wird im Bericht ausgewiesen.
 */
export async function fetchAllSources(ctx: FetchContext, now: string): Promise<{ raw: RawJob[]; results: SourceRunResult[] }> {
  const runnable = ADAPTERS.filter((a) => a.fetchJobs);
  const results: SourceRunResult[] = [];
  const raw: RawJob[] = [];
  await Promise.all(runnable.map(async (a) => {
    const base = { id: a.id, name: a.name, ranAt: now };
    if (ctx.config.enabled[a.id] === false) { results.push({ ...base, status: "skipped", count: 0, message: "Deaktiviert" }); return; }
    if (ctx.browser && !a.browserCapable) { results.push({ ...base, status: "skipped", count: 0, message: "Nur über den Backend-Dienst verfügbar" }); return; }
    const ready = a.ready ? a.ready(ctx) : true;
    if (ready !== true) { results.push({ ...base, status: "skipped", count: 0, message: ready }); return; }
    try {
      const jobs = (await a.fetchJobs!(ctx)).filter((j) => j.title && j.url && j.company);
      raw.push(...jobs);
      results.push({ ...base, status: "ok", count: jobs.length });
    } catch (e) {
      results.push({ ...base, status: "error", count: 0, message: e instanceof Error ? e.message : String(e) });
    }
  }));
  results.sort((a, b) => a.name.localeCompare(b.name));
  return { raw, results };
}
