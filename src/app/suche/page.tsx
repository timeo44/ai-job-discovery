"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import { ADAPTERS } from "@core/sources.ts";
import { useStore } from "@/lib/store";
import { filterJobs, fmtDate, useFilteredJobs, useHome, useScoredJobs } from "@/lib/jobs";
import { FilterPanel, SearchBar } from "@/components/Filters";
import { JobList } from "@/components/JobCard";
import { EmptyJobs } from "@/components/MapListView";
import { useT } from "@/lib/i18n";

const EXAMPLES = [
  "Zeige mir passende Junior-Jobs im Bereich Digitalisierung innerhalb von 45 Minuten Pendelzeit.",
  "Jobs im Bereich Projektmanagement, Prozessmanagement und Business Analysis mit mindestens 80 % Match",
  "Remote-Stellen in Datenanalyse, mindestens CHF 90'000",
  "Stellen für Berufseinsteiger mit wenig Berufserfahrung",
];

export default function SearchPage() {
  const t = useT();
  const list = useFilteredJobs(), all = useScoredJobs(), home = useHome();
  const searching = useStore((s) => s.searching), applyQuery = useStore((s) => s.applyQuery), filters = useStore((s) => s.filters);
  const agents = useStore((s) => s.agents), history = useStore((s) => s.history), update = useStore((s) => s.update);
  const prefs = useStore((s) => s.prefs), city = useStore((s) => s.profile.city);
  const term = filters.query || filters.title || prefs.titles[0] || "";
  const links = ADAPTERS.filter((a) => a.kind === "link-only" && a.searchUrl);
  return (
    <div className="mx-auto grid max-w-[1280px] gap-x-8 px-4 py-6 md:px-8 lg:grid-cols-[300px_1fr]">
      <div className="lg:col-span-2 md:pr-20"><h1 className="mb-3 text-[22px] font-semibold">{t("Jobsuche")}</h1><SearchBar autoFocus /></div>
      <aside className="mt-6 hidden lg:block">
        <div className="card sticky top-4 max-h-[calc(100dvh-140px)] overflow-y-auto scroll-thin"><FilterPanel /></div>
      </aside>
      <div className="mt-6 min-w-0 space-y-6">
        {!filters.query && filters.concepts.length === 0 && (
          <div className="flex flex-wrap gap-1.5">{EXAMPLES.map((e) => <button key={e} className="chip !h-auto !whitespace-normal !rounded-lg py-1.5 text-left hover:!text-text cursor-pointer" onClick={() => applyQuery(e)}>«{e}»</button>)}</div>
        )}
        <section className="card overflow-hidden">
          <p className="border-b border-border px-4 py-2.5 text-[13px]"><span className="num font-semibold">{list.length}</span> <span className="text-muted">von {all.length} Stellen · {(filters.concepts.length || filters.terms?.length ? "Exakte Treffer zuerst, dann nach Relevanz" : t("Sortiert nach Match-Score"))}</span>{list.some((x) => x.flags) && <span className="text-muted"> · <span className="num">{list.filter((x) => x.flags).length}</span> mit Abweichung</span>}</p>
          <JobList items={list} loading={searching} empty={<EmptyJobs />} limit={100} />
        </section>
        {agents.length > 0 && (
          <section><h2 className="text-sm font-semibold">Gespeicherte Suchaufträge</h2>
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
              {agents.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                  <button className="min-w-0 flex-1 text-left hover:underline cursor-pointer" onClick={() => useStore.setState({ filters: a.filters, understood: [`Suchauftrag: ${a.name}`] })}>
                    <span className="block truncate font-medium">{a.name}</span><span className="text-xs text-muted">{filterJobs(all, a.filters, { home }).length} Treffer · angelegt {fmtDate(a.createdAt)} · wird bei jeder Hintergrundsuche geprüft</span>
                  </button>
                  <button className="btn btn-icon btn-ghost btn-danger" aria-label={`Suchauftrag ${a.name} löschen`} onClick={() => update("agents", agents.filter((x) => x.id !== a.id))}><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section><h2 className="text-sm font-semibold">Auf weiteren Plattformen suchen</h2>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">Diese Plattformen bieten keine öffentliche Schnittstelle und dürfen nicht automatisiert ausgelesen werden. Die Links öffnen dort eine Suche{term ? <> nach «{term}»</> : ""} – es werden keine persönlichen Daten übertragen.</p>
          <div className="mt-3 flex flex-wrap gap-2">{links.map((a) => <a key={a.id} className="btn" target="_blank" rel="noopener noreferrer" href={a.searchUrl!(term, filters.location || city)}>{a.name}<ExternalLink size={12} className="text-faint" /></a>)}</div>
        </section>
        {history.length > 0 && (
          <section><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Suchhistorie</h2><button className="btn btn-ghost !text-xs" onClick={() => update("history", [])}>Löschen</button></div>
            <ul className="mt-1 text-[13px]">{history.slice(0, 8).map((h) => <li key={h.id}><button className="w-full truncate py-1 text-left text-muted hover:text-text cursor-pointer" onClick={() => applyQuery(h.query)}>{h.query}</button></li>)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
