// Edge Function `ingest`: Backend-Dienst für die Jobsuche.
//
// Aufruf entweder durch einen angemeldeten Nutzer («Jetzt suchen») oder durch den
// Hintergrunddienst (GitHub Actions, Header x-cron-secret). Fragt alle aktivierten
// Quellen ab – auch jene mit API-Schlüssel oder ohne CORS –, gleicht den Bestand ab
// und schreibt ihn mit der Service Role in die Datenbank. Im Cron-Lauf werden
// zusätzlich je Nutzer Scores berechnet und Benachrichtigungen erzeugt.
import { admin, cors, isCron, json, userFrom } from "../_shared/http.ts";
import { runIngest, buildNotifications, deadlineNotifications, DEFAULT_RULES } from "../_shared/core/pipeline.ts";
import { ADAPTERS, DEFAULT_SOURCE_CONFIG, type SourceConfig } from "../_shared/core/sources.ts";
import { computeMatches } from "../_shared/core/matching.ts";
import { normCompany } from "../_shared/core/normalize.ts";
import { DEFAULT_PREFERENCES, DEFAULT_WEIGHTS, EMPTY_LEARNED, EMPTY_PROFILE, type Job } from "../_shared/core/types.ts";

const TOKEN = /^[a-z0-9][a-z0-9._-]{0,60}$/i;
const MIN_INTERVAL_MIN = 10; // Schonung der Quellen bei manuellen Läufen
const uniq = (list: string[]) => [...new Set(list.map((s) => s.trim()).filter(Boolean))];
const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const cron = isCron(req);
  const user = cron ? null : await userFrom(req);
  if (!cron && !user) return json(req, { error: "Nicht angemeldet" }, 401);

  const sb = admin();
  try {
    // Manuelle Läufe drosseln: liegt der letzte Lauf erst wenige Minuten zurück, dessen Ergebnis zurückgeben.
    const { data: last } = await sb.from("ingest_runs").select("ran_at, report, sources").order("ran_at", { ascending: false }).limit(1).maybeSingle();
    if (!cron && last && Date.now() - new Date(last.ran_at).getTime() < MIN_INTERVAL_MIN * 60e3) {
      return json(req, { report: last.report, sources: last.sources, throttled: true });
    }

    // Quellenkonfiguration: Vorgaben + Firmenkennungen und Suchbegriffe aller Nutzer.
    const [{ data: settings }, { data: prefs }, { data: profiles }] = await Promise.all([
      sb.from("user_settings").select("user_id, data"), sb.from("preferences").select("user_id, data, weights, learned"), sb.from("profiles").select("user_id, data"),
    ]);
    const cfgs = (settings ?? []).map((s) => (s.data?.sources ?? {}) as Partial<SourceConfig>);
    const tokens = (key: "greenhouse" | "lever" | "smartrecruiters" | "personio") =>
      uniq([...DEFAULT_SOURCE_CONFIG[key], ...cfgs.flatMap((c) => c[key] ?? [])]).filter((t) => TOKEN.test(t)).slice(0, 60);
    const enabled: Record<string, boolean> = { ...DEFAULT_SOURCE_CONFIG.enabled };
    // Eine Quelle läuft, sobald mindestens ein Nutzer sie aktiviert hat.
    for (const a of ADAPTERS) if (a.fetchJobs && cfgs.some((c) => c.enabled?.[a.id] === true)) enabled[a.id] = true;
    const config: SourceConfig = {
      greenhouse: tokens("greenhouse"), lever: tokens("lever"), smartrecruiters: tokens("smartrecruiters"), personio: tokens("personio"),
      enabled,
      keywords: uniq([...cfgs.flatMap((c) => c.keywords ?? []), ...(prefs ?? []).flatMap((p) => (p.data?.titles ?? []) as string[])]).slice(0, 8),
      includeRemoteAbroad: cfgs.length ? cfgs.some((c) => c.includeRemoteAbroad !== false) : true,
      secrets: { adzunaAppId: Deno.env.get("ADZUNA_APP_ID"), adzunaAppKey: Deno.env.get("ADZUNA_APP_KEY"), joobleKey: Deno.env.get("JOOBLE_API_KEY") },
    };

    const { data: rows, error: loadErr } = await sb.from("jobs").select("data").limit(10000);
    if (loadErr) throw loadErr;
    const existing = (rows ?? []).map((r) => r.data as Job);
    const known = new Set(existing.map((j) => j.id));

    const result = await runIngest(existing, { config, fetch, browser: false });
    const jobs = result.jobs.filter((j) => !j.isSample);

    // Firmen, Stellen, Originalinserate und Quellenstatus schreiben.
    const companies = new Map<string, { id: string; name: string; logo_url: string | null; updated_at: string }>();
    for (const j of jobs) { const id = normCompany(j.company); if (id) companies.set(id, { id, name: j.company, logo_url: j.companyLogo ?? null, updated_at: result.ranAt }); }
    for (const part of chunks([...companies.values()], 500)) { const { error } = await sb.from("companies").upsert(part); if (error) throw error; }
    for (const part of chunks(jobs, 200)) {
      const { error } = await sb.from("jobs").upsert(part.map((j) => ({
        id: j.id, fingerprint: j.fingerprint, title: j.title, company: j.company, company_id: normCompany(j.company) || null,
        location: j.location, canton: j.canton ?? null, lat: j.lat ?? null, lng: j.lng ?? null, remote: j.remote, status: j.status,
        published_at: j.publishedAt ?? null, expires_at: j.expiresAt ?? null, first_seen_at: j.firstSeenAt, last_checked_at: j.lastCheckedAt, data: j,
      })));
      if (error) throw error;
    }
    const postings = jobs.flatMap((j) => j.sources.map((s) => ({ job_id: j.id, source_id: s.sourceId, external_id: s.externalId, url: s.url, published_at: s.publishedAt ?? null, last_seen_at: s.lastSeenAt })));
    for (const part of chunks(postings, 500)) { const { error } = await sb.from("job_postings").upsert(part, { onConflict: "source_id,external_id" }); if (error) throw error; }
    // Stellen, die der Abgleich nach der Aufbewahrungsfrist verworfen hat, entfernen.
    const keep = new Set(jobs.map((j) => j.id));
    const gone = existing.filter((j) => !keep.has(j.id)).map((j) => j.id);
    for (const part of chunks(gone, 200)) await sb.from("jobs").delete().in("id", part);
    await sb.from("sources").upsert(ADAPTERS.map((a) => {
      const r = result.sources.find((x) => x.id === a.id);
      return { id: a.id, name: a.name, kind: a.kind, ...(r ? { last_run_at: r.ranAt, last_status: r.status, last_count: r.count, last_message: r.message ?? null } : {}) };
    }));
    await sb.from("ingest_runs").insert({ trigger: cron ? "cron" : "user", report: result.report, sources: result.sources });

    // Hintergrundlauf: je Nutzer Scores berechnen und über neue Treffer benachrichtigen.
    let notified = 0;
    if (cron) {
      const fresh = jobs.filter((j) => !known.has(j.id) && j.status === "active");
      const active = jobs.filter((j) => j.status === "active");
      for (const p of profiles ?? []) {
        const st = (settings ?? []).find((s) => s.user_id === p.user_id)?.data ?? {};
        if (!st.onboarded) continue;
        const pr = (prefs ?? []).find((x) => x.user_id === p.user_id);
        const profile = { ...EMPTY_PROFILE, ...p.data };
        const preferences = { ...DEFAULT_PREFERENCES, ...pr?.data, importance: { ...DEFAULT_PREFERENCES.importance, ...pr?.data?.importance } };
        const matches = computeMatches(active, profile, preferences, { ...DEFAULT_WEIGHTS, ...pr?.weights }, { ...EMPTY_LEARNED, ...pr?.learned });
        const scores = Object.values(matches).filter((m) => m.score >= 50).map((m) => ({ user_id: p.user_id, job_id: m.jobId, score: m.score, data: { reasons: m.reasons, weaknesses: m.weaknesses }, computed_at: result.ranAt }));
        await sb.from("match_scores").delete().eq("user_id", p.user_id);
        for (const part of chunks(scores, 500)) await sb.from("match_scores").insert(part);

        const rules = { ...DEFAULT_RULES, ...st.rules };
        const drafts = buildNotifications(fresh, matches, preferences, profile, rules);
        if (rules.deadlines) {
          const { data: saved } = await sb.from("job_interactions").select("job_id").eq("user_id", p.user_id).eq("saved", true);
          const ids = new Set((saved ?? []).map((s) => s.job_id));
          drafts.push(...deadlineNotifications(active.filter((j) => ids.has(j.id))));
        }
        if (!drafts.length) continue;
        const { data: have } = await sb.from("notifications").select("data").eq("user_id", p.user_id);
        const seen = new Set((have ?? []).map((n) => `${n.data?.type}:${n.data?.jobId}`));
        const add = drafts.filter((d) => !seen.has(`${d.type}:${d.jobId}`)).slice(0, 30).map((d) => {
          const id = crypto.randomUUID();
          return { id, user_id: p.user_id, type: d.type, created_at: result.ranAt, data: { ...d, id, createdAt: result.ranAt } };
        });
        if (!add.length) continue;
        await sb.from("notifications").insert(add);
        notified += add.length;
        if (st.emailNotifications) await sendMail(sb, p.user_id, add.map((a) => a.data));
      }
    }
    return json(req, { report: result.report, sources: result.sources, notified });
  } catch (e) {
    console.error(e);
    return json(req, { error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

/** Optionaler E-Mail-Versand über Resend. Ohne RESEND_API_KEY geschieht nichts. */
async function sendMail(sb: ReturnType<typeof admin>, userId: string, items: { title: string; body: string }[]) {
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("MAIL_FROM");
  if (!key || !from) return;
  const { data } = await sb.auth.admin.getUserById(userId);
  const to = data.user?.email;
  if (!to) return;
  const appUrl = Deno.env.get("APP_URL") ?? "";
  const text = `${items.map((i) => `${i.title}\n${i.body}`).join("\n\n")}${appUrl ? `\n\nZur App: ${appUrl}` : ""}\n\nE-Mail-Benachrichtigungen lassen sich in den Einstellungen abschalten.`;
  await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject: `${items.length} neue Job-Treffer`, text }),
  }).catch((e) => console.error("Mailversand fehlgeschlagen", e));
}
