"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { isNew, useScoredJobs, type Scored } from "@/lib/jobs";
import { JobList } from "@/components/JobCard";
import { EmptyJobs } from "@/components/MapListView";
import { PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function MatchesPage() {
  const t = useT();
  const all = useScoredJobs(), interactions = useStore((s) => s.interactions), searching = useStore((s) => s.searching), learned = useStore((s) => s.learned.enabled);
  const feeds = useMemo(() => {
    const today = new Date().toDateString();
    const f: { id: string; label: string; hint: string; items: Scored[] }[] = [
      { id: "best", label: "Beste Matches", hint: "Alle Stellen ab 65 % – absteigend.", items: all.filter((s) => s.match.score >= 65) },
      { id: "top", label: "Besonders gute Übereinstimmungen", hint: "90 % und mehr.", items: all.filter((s) => s.match.score >= 90) },
      { id: "new", label: "Neu für dich", hint: "In den letzten 3 Tagen erschienen und noch nicht angesehen.", items: all.filter((s) => isNew(s.job, 3) && !interactions[s.job.id]?.viewedAt) },
      { id: "today", label: "Heute veröffentlicht", hint: "Mit heutigem Veröffentlichungsdatum.", items: all.filter((s) => s.job.publishedAt && new Date(s.job.publishedAt).toDateString() === today) },
      { id: "near", label: "In deiner Nähe", hint: "Geschätzte Pendelzeit bis 30 Minuten.", items: all.filter((s) => s.match.commuteMinutes !== undefined && s.match.commuteMinutes <= 30) },
      { id: "remote", label: "Remote-Arbeit", hint: "Vollständig remote ausgeschrieben.", items: all.filter((s) => s.job.remote === "remote") },
      { id: "career", label: "Passende Karrierechancen", hint: "Anzeige nennt Entwicklungsmöglichkeiten, Match ab 55 %.", items: all.filter((s) => s.match.score >= 55 && (s.match.factors.find((x) => x.key === "potential")?.score ?? 0) >= 75) },
      { id: "saved", label: "Gespeicherte Jobs", hint: "Von dir gemerkt.", items: all.filter((s) => interactions[s.job.id]?.saved) },
      { id: "viewed", label: "Kürzlich angesehen", hint: "Zuletzt geöffnete Stellen.", items: all.filter((s) => interactions[s.job.id]?.viewedAt).sort((a, b) => interactions[b.job.id]!.viewedAt!.localeCompare(interactions[a.job.id]!.viewedAt!)).slice(0, 30) },
    ];
    return f;
  }, [all, interactions]);
  const [tab, setTab] = useState("best");
  const cur = feeds.find((f) => f.id === tab)!;
  return (
    <div className="mx-auto max-w-[900px] px-4 py-6 md:px-8">
      <PageHeader title={t("Meine Matches")} sub={learned ? "Der Feed lernt mit: Speichern, Ausblenden und «Uninteressant» verschieben die Gewichtung ähnlicher Stellen. Einsehbar unter Gespeicherte Jobs → Gelernte Präferenzen." : "Das Lernen aus deinem Verhalten ist ausgeschaltet."} />
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-3 scroll-thin" role="tablist">
        {feeds.map((f) => <button key={f.id} role="tab" aria-selected={tab === f.id} onClick={() => setTab(f.id)} className={`chip !h-8 !px-3 cursor-pointer ${tab === f.id ? "!bg-text !text-bg !border-text" : "hover:!text-text"}`}>{t(f.label)} <span className="num opacity-70">{f.items.length}</span></button>)}
      </div>
      <p className="mb-3 text-xs text-muted">{cur.hint}</p>
      <div className="card overflow-hidden"><JobList items={cur.items} loading={searching} empty={all.length ? undefined : <EmptyJobs />} limit={80} /></div>
    </div>
  );
}
