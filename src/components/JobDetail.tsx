"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, CircleHelp, Copy, ExternalLink, EyeOff, Minus, ThumbsDown, Train, TriangleAlert, X } from "lucide-react";
import { CONTRACT_LABEL, EDU_LABEL, FACTOR_LABELS, REMOTE_LABEL, SENIORITY_LABEL } from "@core/matching.ts";
import { conceptLabel, similarity } from "@core/taxonomy.ts";
import type { EducationLevel } from "@core/types.ts";
import { useStore } from "@/lib/store";
import { APP_STATUSES, type AppStatus } from "@/lib/repo";
import { fmtAgo, fmtDate, fmtSalary, fmtWorkload, useHome, useScoredJobs, type Scored } from "@/lib/jobs";
import { assist, aiStatus, type AssistTask } from "@/lib/ai";
import { localAssist } from "@/lib/assistant";
import { CompanyLogo, MethodNote, ScoreBadge, ScoreBar, Sheet } from "./ui";
import { JobCard, SaveButton } from "./JobCard";

const JobMap = dynamic(() => import("./JobMap"), { ssr: false });

const NA = <span className="text-faint">nicht angegeben</span>;
const TASKS: { id: AssistTask; label: string }[] = [
  { id: "summary", label: "Anzeige zusammenfassen" }, { id: "cover-letter", label: "Bewerbungsschreiben" }, { id: "cv-tips", label: "Lebenslauf optimieren" },
  { id: "interview", label: "Interviewfragen" }, { id: "company", label: "Unternehmen analysieren" }, { id: "salary", label: "Gehaltsinformationen" },
];

function Facts({ scored }: { scored: Scored }) {
  const { job: j, match: m } = scored;
  const rows: [string, React.ReactNode][] = [
    ["Gehalt", fmtSalary(j) ?? NA], ["Arbeitspensum", fmtWorkload(j) ?? NA], ["Vertragsart", j.contract === "unknown" ? NA : CONTRACT_LABEL[j.contract]],
    ["Homeoffice", j.remote === "unknown" ? NA : REMOTE_LABEL[j.remote]], ["Erfahrungsstufe", j.seniority === "unknown" ? NA : SENIORITY_LABEL[j.seniority]],
    ["Veröffentlicht", j.publishedAt ? `${fmtDate(j.publishedAt)} (${fmtAgo(j.publishedAt)})` : NA], ["Bewerbungsfrist", j.expiresAt ? fmtDate(j.expiresAt) : NA],
    ["Pendelzeit", j.remote === "remote" ? "entfällt (Remote)" : m.commuteMinutes !== undefined ? `ca. ${m.commuteMinutes} Min. · ${m.distanceKm} km Luftlinie (Schätzung)` : NA],
    ["Sprachen", j.languages.length ? j.languages.join(", ") : NA], ["Ausbildung", j.education ? EDU_LABEL[j.education as EducationLevel] : NA],
    ["Branche", j.industry ? conceptLabel(j.industry) : NA], ["Zuletzt geprüft", fmtDate(j.lastCheckedAt)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-3">
      {rows.map(([k, v]) => <div key={k}><dt className="text-xs text-faint">{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

function Transit({ scored }: { scored: Scored }) {
  const city = useStore((s) => s.profile.city);
  const [state, setState] = useState<{ loading?: boolean; text?: string }>({});
  const j = scored.job;
  if (j.remote === "remote" || !j.city || !city) return null;
  const run = async () => {
    setState({ loading: true });
    try {
      // Offene Fahrplandaten der Schweiz (transport.opendata.ch). Übertragen werden nur die beiden Ortsnamen.
      const res = await fetch(`https://transport.opendata.ch/v1/connections?from=${encodeURIComponent(city)}&to=${encodeURIComponent(j.city!)}&limit=4`);
      const data = await res.json();
      const mins = (data.connections ?? []).map((c: { duration: string }) => { const m = c.duration?.match(/(\d+)d(\d+):(\d+)/); return m ? Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]) : undefined; }).filter((x: number | undefined): x is number => x !== undefined);
      setState({ text: mins.length ? `ÖV ${city} → ${j.city}: schnellste Verbindung ${Math.min(...mins)} Min. (Bahnhof zu Bahnhof, laut Fahrplan)` : "Keine ÖV-Verbindung gefunden." });
    } catch { setState({ text: "Fahrplanauskunft ist momentan nicht erreichbar." }); }
  };
  return state.text
    ? <p className="text-[13px] text-muted"><Train size={13} className="inline -mt-0.5 mr-1" />{state.text}</p>
    : <button className="btn" onClick={run} disabled={state.loading}><Train size={14} />{state.loading ? "Frage Fahrplan ab …" : "ÖV-Fahrzeit laut Fahrplan abfragen"}</button>;
}

function Analysis({ scored }: { scored: Scored }) {
  const { job: j, match: m } = scored;
  const icon = { met: <Check size={14} className="text-score-top" />, partial: <Minus size={14} className="text-score-mid" />, missing: <X size={14} className="text-danger" />, unknown: <CircleHelp size={14} className="text-faint" /> };
  const groups = [["met", "Erfüllt"], ["partial", "Teilweise erfüllt"], ["missing", "Nicht erkennbar erfüllt"], ["unknown", "Nicht automatisch prüfbar"]] as const;
  const realismText = { hoch: "Kompetenzen und Erfahrung decken die Anforderungen weitgehend ab.", mittel: "Ein Teil der Anforderungen ist abgedeckt – eine Bewerbung braucht eine gute Begründung.", gering: "Wesentliche Anforderungen sind nicht abgedeckt oder eine zwingende Präferenz ist verletzt." }[m.realism];
  return (
    <div className="space-y-7">
      {m.capped && <p className="flex gap-2 rounded-ctl bg-danger-soft px-3 py-2 text-[13px] text-danger"><TriangleAlert size={15} className="mt-0.5 shrink-0" />Score gedeckelt: {m.capped}.</p>}
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {m.factors.filter((f) => f.weight > 0 || f.score !== null).map((f) => <ScoreBar key={f.key} score={f.score} label={FACTOR_LABELS[f.key]} note={f.note} />)}
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Warum passt die Stelle zu mir?</h3>
          {m.reasons.length ? <ul className="mt-2 space-y-1.5 text-[13px]">{m.reasons.map((r) => <li key={r} className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-score-top" />{r}</li>)}</ul> : <p className="mt-2 text-[13px] text-muted">Es wurden keine klaren Übereinstimmungen gefunden.</p>}
        </div>
        <div>
          <h3 className="text-sm font-semibold">Mögliche Schwächen und Nachteile</h3>
          {m.weaknesses.length ? <ul className="mt-2 space-y-1.5 text-[13px]">{m.weaknesses.map((r) => <li key={r} className="flex gap-2"><TriangleAlert size={14} className="mt-0.5 shrink-0 text-score-low" />{r}</li>)}</ul> : <p className="mt-2 text-[13px] text-muted">Keine erkannt. Das heisst nicht, dass es keine gibt – lies die Anzeige kritisch.</p>}
        </div>
      </div>
      {j.requirements.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Anforderungen der Anzeige im Abgleich</h3>
          <div className="mt-2 space-y-3">
            {groups.map(([status, label]) => {
              const rows = m.requirementChecks.filter((r) => r.status === status);
              return rows.length ? (
                <div key={status}><p className="eyebrow mb-1">{label}</p>
                  <ul className="space-y-1 text-[13px]">{rows.map((r) => <li key={r.text} className="flex gap-2"><span className="mt-0.5 shrink-0">{icon[status]}</span>{r.text}</li>)}</ul>
                </div>
              ) : null;
            })}
          </div>
        </div>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        <div><h3 className="text-sm font-semibold">Fehlende Kompetenzen</h3>
          <p className="mt-2 text-[13px]">{m.missingSkills.length ? m.missingSkills.join(", ") : <span className="text-muted">Keine der erkannten Kompetenzfelder fehlt.</span>}</p></div>
        <div><h3 className="text-sm font-semibold">Wie realistisch ist eine Bewerbung?</h3>
          <p className="mt-2 text-[13px]"><span className="font-medium capitalize">{m.realism}.</span> {realismText}</p></div>
      </div>
      {m.unknown.length > 0 && <div><h3 className="text-sm font-semibold">Nicht bewertet</h3><p className="mt-2 text-[13px] text-muted">{m.unknown.join(" ")} Diese Punkte fliessen nicht in den Score ein.</p></div>}
      <p className="text-xs text-faint">Die Bewertung ist regelbasiert und semantisch (verwandte Kompetenzfelder werden anteilig angerechnet). Sie stützt sich nur auf Angaben aus deinem Profil und der Anzeige.</p>
    </div>
  );
}

function Assistant({ scored }: { scored: Scored }) {
  const profile = useStore((s) => s.profile), cvs = useStore((s) => s.cvs), consent = useStore((s) => s.settings.aiConsent), toast = useStore((s) => s.toast);
  const apps = useStore((s) => s.applications), patch = useStore((s) => s.patchApplication), setStatus = useStore((s) => s.setApplicationStatus);
  const [cvId, setCvId] = useState(cvs.find((c) => c.active)?.id ?? cvs[0]?.id ?? "");
  const [out, setOut] = useState<{ task: AssistTask; text: string; method: "ki" | "regeln" } | undefined>();
  const [busy, setBusy] = useState<AssistTask | undefined>();
  const [ai, setAi] = useState<boolean | undefined>();
  useEffect(() => { aiStatus().then((s) => setAi(s.available)); }, []);
  const run = async (task: AssistTask) => {
    setBusy(task);
    try {
      const res = await assist(task, scored.job, scored.match, cvs.find((c) => c.id === cvId)?.text ?? "");
      setOut(res ? { task, ...res } : { task, text: localAssist(task, scored.job, scored.match, profile), method: "regeln" });
    } catch (e) {
      toast(`KI-Dienst: ${(e as Error).message}`, "error");
      setOut({ task, text: localAssist(task, scored.job, scored.match, profile), method: "regeln" });
    } finally { setBusy(undefined); }
  };
  const saveLetter = () => {
    if (!out) return;
    let app = apps.find((a) => a.jobId === scored.job.id);
    if (!app) { setStatus(scored.job, "preparing"); app = useStore.getState().applications.find((a) => a.jobId === scored.job.id); }
    if (app) { patch(app.id, { coverLetter: out.text }); toast("Entwurf bei der Bewerbung gespeichert", "success"); }
  };
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted">
        {ai && consent ? "Der KI-Dienst erstellt die Texte auf Basis deines Profils, des gewählten Lebenslaufs und dieser Anzeige." : ai ? "Ein KI-Dienst ist verfügbar, aber du hast der Übermittlung deiner Profildaten noch nicht zugestimmt (Einstellungen → KI). Bis dahin werden lokale Vorlagen verwendet." : "Kein KI-Dienst konfiguriert. Es werden lokale Vorlagen verwendet, die nur Fakten aus Profil und Anzeige einsetzen."}
        {" "}Es werden keine Qualifikationen erfunden, und es wird nie etwas automatisch versendet.
      </p>
      {cvs.length > 0 && (
        <label className="flex items-center gap-2 text-[13px]"><span className="text-muted">Lebenslauf-Version:</span>
          <select className="input !w-auto" value={cvId} onChange={(e) => setCvId(e.target.value)}>{cvs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">{TASKS.map((t) => <button key={t.id} className={`btn ${out?.task === t.id ? "!border-text" : ""}`} disabled={!!busy} onClick={() => run(t.id)}>{busy === t.id ? "Erstelle …" : t.label}</button>)}</div>
      {busy && !out && <div className="space-y-2"><div className="skeleton h-3.5 w-full" /><div className="skeleton h-3.5 w-5/6" /><div className="skeleton h-3.5 w-2/3" /></div>}
      {out && (
        <div className="card anim-rise">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <MethodNote method={out.method} />
            <div className="flex gap-1">
              <button className="btn btn-ghost" onClick={() => { navigator.clipboard.writeText(out.text); toast("In die Zwischenablage kopiert", "success"); }}><Copy size={14} />Kopieren</button>
              {out.task === "cover-letter" && <button className="btn" onClick={saveLetter}>Bei Bewerbung speichern</button>}
            </div>
          </div>
          <textarea className="block min-h-72 w-full resize-y bg-transparent p-3 text-[13px] leading-relaxed outline-none" value={out.text} onChange={(e) => setOut({ ...out, text: e.target.value })} aria-label="Ergebnis (bearbeitbar)" />
        </div>
      )}
    </div>
  );
}

export default function JobDetail() {
  const openId = useStore((s) => s.openJobId), open = useStore((s) => s.open);
  const jobs = useStore((s) => s.jobs), matches = useStore((s) => s.matches);
  const hide = useStore((s) => s.hide), apps = useStore((s) => s.applications), setStatus = useStore((s) => s.setApplicationStatus);
  const all = useScoredJobs(), home = useHome();
  const [tab, setTab] = useState<"overview" | "analysis" | "assistant">("overview");
  const [showSimilar, setShowSimilar] = useState(false);
  useEffect(() => { setTab("overview"); setShowSimilar(false); }, [openId]);
  const scored = useMemo(() => { const job = jobs.find((j) => j.id === openId); return job && matches[job.id] ? { job, match: matches[job.id] } : undefined; }, [jobs, matches, openId]);
  const similar = useMemo(() => scored ? all.filter((s) => s.job.id !== scored.job.id).map((s) => ({ s, sim: similarity(scored.job.skills, s.job.skills) })).filter((x) => x.sim >= 0.5).sort((a, b) => b.sim - a.sim).slice(0, 5).map((x) => x.s) : [], [all, scored]);
  if (!scored) return <Sheet open={!!openId} onClose={() => open(undefined)} label="Stellendetails" wide><div className="p-6 text-[13px] text-muted">Diese Stelle ist nicht mehr verfügbar.</div></Sheet>;
  const { job: j, match: m } = scored;
  const app = apps.find((a) => a.jobId === j.id);
  const primary = j.sources[0];
  return (
    <Sheet open onClose={() => open(undefined)} label={`Stellendetails: ${j.title}`} wide>
      <header className="border-b border-border px-5 pb-4 pt-4 md:px-7 md:pt-6">
        <div className="flex items-start gap-4">
          <CompanyLogo name={j.company} src={j.companyLogo} size={48} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold leading-snug md:text-xl">{j.title}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{j.company} · {j.location}</p>
            {j.isSample && <p className="mt-1.5 inline-block rounded bg-surface-2 px-2 py-0.5 text-xs">Beispieldatensatz – frei erfunden, kein echtes Inserat</p>}
            {j.status !== "active" && <p className="mt-1.5 inline-block rounded bg-danger-soft px-2 py-0.5 text-xs text-danger">Diese Anzeige ist {j.status === "expired" ? "abgelaufen" : "nicht mehr online"}.</p>}
          </div>
          <div className="text-center"><ScoreBadge score={m.score} size="lg" /><p className="mt-1 text-[10px] uppercase tracking-wider text-faint">Match</p></div>
          <button className="btn btn-icon btn-ghost -mr-2 -mt-1" onClick={() => open(undefined)} aria-label="Schliessen"><X size={18} /></button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {primary?.url ? <a className="btn btn-accent" href={primary.url} target="_blank" rel="noopener noreferrer" onClick={() => !app && setStatus(j, "interesting")}>Jetzt bewerben <ExternalLink size={14} /></a> : <span className="btn" aria-disabled>Kein Originallink (Beispiel)</span>}
          <SaveButton scored={scored} withLabel />
          <select className="input !w-auto" aria-label="Bewerbungsstatus ändern" value={app?.status ?? ""} onChange={(e) => e.target.value && setStatus(j, e.target.value as AppStatus)}>
            <option value="">Bewerbungsstatus …</option>{APP_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button className="btn btn-ghost" onClick={() => hide(j)}><EyeOff size={14} />Ausblenden</button>
          <button className="btn btn-ghost" onClick={() => hide(j, true)}><ThumbsDown size={14} />Uninteressant</button>
        </div>
        <nav className="-mb-4 mt-4 flex gap-5 text-[13px]" role="tablist">
          {([["overview", "Stelle"], ["analysis", "KI-Analyse"], ["assistant", "Bewerbungsassistent"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`border-b-2 pb-2.5 cursor-pointer transition-colors ${tab === id ? "border-text font-medium" : "border-transparent text-muted hover:text-text"}`}>{label}</button>
          ))}
        </nav>
      </header>
      <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5 md:px-7">
        {tab === "overview" && (
          <div className="space-y-7">
            <Facts scored={scored} />
            <Transit scored={scored} />
            {[["Aufgaben", j.tasks], ["Anforderungen", j.requirements], ["Benefits", j.benefits]].map(([title, items]) => (items as string[]).length > 0 && (
              <section key={title as string}><h3 className="text-sm font-semibold">{title as string}</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] marker:text-faint">{(items as string[]).map((t) => <li key={t}>{t}</li>)}</ul>
              </section>
            ))}
            <section><h3 className="text-sm font-semibold">Originale Stellenbeschreibung</h3>
              {j.description ? <div className="mt-2 max-w-[68ch] whitespace-pre-line text-[13px] leading-relaxed text-muted">{j.description.replace(/^## /gm, "")}</div> : <p className="mt-2 text-[13px] text-muted">Die Quelle liefert keinen Beschreibungstext. Bitte das Originalinserat öffnen.</p>}
            </section>
            <section><h3 className="text-sm font-semibold">Unternehmensinformationen</h3>
              <p className="mt-2 text-[13px] text-muted">{j.company}{j.industry ? ` · Branche laut Anzeige: ${conceptLabel(j.industry)}` : ""}{j.department ? ` · Bereich: ${j.department}` : ""}. Weitere Angaben zum Unternehmen liefert die Quelle nicht.</p>
            </section>
            {j.lat !== undefined && (
              <section><h3 className="text-sm font-semibold">Standort</h3>
                <div className="mt-2 h-52 overflow-hidden rounded-card border border-border"><JobMap items={[scored]} home={home} selectedId={undefined} onSelect={() => {}} fitKey={j.id} /></div>
                <p className="mt-1.5 text-xs text-faint">Markiert ist das Ortszentrum von {j.city}, nicht die Firmenadresse.</p>
              </section>
            )}
            <section><h3 className="text-sm font-semibold">Originalquellen</h3>
              {j.isSample ? <p className="mt-2 text-[13px] text-muted">Beispieldaten haben keine Quelle.</p> : (
                <ul className="mt-2 divide-y divide-border rounded-card border border-border text-[13px]">
                  {j.sources.map((s) => (
                    <li key={`${s.sourceId}:${s.externalId}`} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="min-w-0"><span className="block truncate">{s.sourceName}</span><span className="block truncate text-xs text-faint">ID {s.externalId} · zuletzt gesehen {fmtDate(s.lastSeenAt)}</span></span>
                      <a className="btn shrink-0" href={s.url} target="_blank" rel="noopener noreferrer">Zur Originalanzeige <ExternalLink size={13} /></a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <button className="btn" onClick={() => setShowSimilar(!showSimilar)}>Ähnliche Jobs anzeigen ({similar.length})</button>
              {showSimilar && (similar.length ? <div className="mt-3 divide-y divide-border rounded-card border border-border">{similar.map((s) => <JobCard key={s.job.id} scored={s} />)}</div> : <p className="mt-2 text-[13px] text-muted">Keine ähnlichen Stellen im aktuellen Bestand.</p>)}
            </section>
          </div>
        )}
        {tab === "analysis" && <Analysis scored={scored} />}
        {tab === "assistant" && <Assistant scored={scored} />}
      </div>
    </Sheet>
  );
}
