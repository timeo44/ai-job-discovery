"use client";

import { useMemo } from "react";
import { conceptLabel } from "@core/taxonomy.ts";
import { EMPTY_LEARNED } from "@core/types.ts";
import { useStore } from "@/lib/store";
import { fmtDate } from "@/lib/jobs";
import { JobList } from "@/components/JobCard";
import { Empty, PageHeader, Toggle } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function SavedPage() {
  const t = useT();
  const jobs = useStore((s) => s.jobs), matches = useStore((s) => s.matches), interactions = useStore((s) => s.interactions);
  const unhide = useStore((s) => s.unhide), learned = useStore((s) => s.learned), update = useStore((s) => s.update);
  const saved = useMemo(() => jobs.filter((j) => interactions[j.id]?.saved && matches[j.id]).map((job) => ({ job, match: matches[job.id] })).sort((a, b) => interactions[b.job.id]!.saved!.localeCompare(interactions[a.job.id]!.saved!)), [jobs, matches, interactions]);
  const hidden = useMemo(() => jobs.filter((j) => interactions[j.id]?.hidden), [jobs, interactions]);
  const learnedRows = [...Object.entries(learned.concepts).map(([k, v]) => ({ kind: "concepts" as const, key: k, label: conceptLabel(k), v })), ...Object.entries(learned.companies).map(([k, v]) => ({ kind: "companies" as const, key: k, label: `Firma: ${k}`, v }))].sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const remove = (kind: "concepts" | "companies", key: string) => update("learned", (l) => { const next = { ...l[kind] }; delete next[key]; return { ...l, [kind]: next }; });
  return (
    <div className="mx-auto max-w-[900px] px-4 py-6 md:px-8">
      <PageHeader title={t("Gespeicherte Jobs")} sub="Gemerkte Stellen erscheinen automatisch auch im Bewerbungs-Board in der Spalte «Gemerkt»." />
      <div className="card overflow-hidden">
        <JobList items={saved} empty={<Empty title="Noch nichts gespeichert">Mit dem Lesezeichen an einer Stelle merkst du sie hier vor.</Empty>} />
      </div>

      <h2 className="mt-10 text-sm font-semibold">Gelernte Präferenzen</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">Aus Speichern (+), Bewerben (+), Ausblenden (−) und «Uninteressant» (−) leitet die App ab, welche Tätigkeitsfelder und Firmen dich interessieren. Das fliesst in den Faktor «Interessen & Ziele» ein. Du kannst einzelne Einträge entfernen oder das Lernen abschalten.</p>
      <div className="mt-2 max-w-md"><Toggle checked={learned.enabled} onChange={(enabled) => update("learned", { ...learned, enabled })} label="Aus meinem Verhalten lernen" /></div>
      {learnedRows.length === 0 ? <p className="mt-2 text-[13px] text-muted">Noch keine abgeleiteten Präferenzen.</p> : (
        <>
          <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
            {learnedRows.slice(0, 40).map((r) => (
              <li key={r.kind + r.key} className="flex items-center gap-3 px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="relative h-1.5 w-28 rounded-full bg-surface-2"><span className={`absolute top-0 h-full rounded-full ${r.v > 0 ? "left-1/2 bg-score-top" : "right-1/2 bg-score-low"}`} style={{ width: `${Math.abs(r.v) * 50}%` }} /></span>
                <span className="num w-10 text-right text-xs">{r.v > 0 ? "+" : ""}{r.v.toFixed(2)}</span>
                <button className="btn btn-ghost !h-7 !text-xs" onClick={() => remove(r.kind, r.key)}>Entfernen</button>
              </li>
            ))}
          </ul>
          <button className="btn mt-2" onClick={() => update("learned", { ...EMPTY_LEARNED, enabled: learned.enabled })}>Alle gelernten Präferenzen zurücksetzen</button>
        </>
      )}

      <h2 className="mt-10 text-sm font-semibold">Ausgeblendete Jobs <span className="num font-normal text-muted">{hidden.length}</span></h2>
      {hidden.length === 0 ? <p className="mt-2 text-[13px] text-muted">Keine ausgeblendeten Stellen.</p> : (
        <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
          {hidden.map((j) => (
            <li key={j.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1"><span className="block truncate">{j.title}</span><span className="block truncate text-xs text-muted">{j.company} · {interactions[j.id]?.notInterested ? "als uninteressant markiert" : "ausgeblendet"} am {fmtDate(interactions[j.id]?.hidden)}</span></span>
              <button className="btn" onClick={() => unhide(j.id)}>Wieder anzeigen</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
