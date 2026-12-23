"use client";

import { useMemo } from "react";
import Link from "next/link";
import MapListView from "@/components/MapListView";
import { useStore } from "@/lib/store";
import { isNew, useScoredJobs } from "@/lib/jobs";

function Summary() {
  const all = useScoredJobs();
  const saved = useStore((s) => Object.values(s.interactions).filter((i) => i.saved).length);
  const open = useStore((s) => s.applications.filter((a) => !["rejected", "closed", "interesting", "saved"].includes(a.status)).length);
  const name = useStore((s) => s.profile.name.split(" ")[0]);
  const setFilters = useStore((s) => s.setFilters);
  const stats = useMemo(() => ({
    strong: all.filter((s) => s.match.score >= 80).length,
    fresh: all.filter((s) => isNew(s.job, 3)).length,
    avg: all.length ? Math.round(all.reduce((a, s) => a + s.match.score, 0) / all.length) : 0,
  }), [all]);
  const best = all[0];
  return (
    <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1 border-b border-border px-4 py-3 text-[13px] md:pr-24">
      <p className="text-muted">
        {best ? <>{name ? `${name}, dein` : "Dein"} bester Match heute: <button className="font-medium text-text underline decoration-border-strong underline-offset-2 hover:decoration-text cursor-pointer" onClick={() => useStore.getState().open(best.job.id)}>{best.job.title}</button> <span className="num">({best.match.score} %)</span></> : "Noch keine Stellen bewertet."}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted">
        <button className="hover:text-text cursor-pointer" onClick={() => setFilters({ minScore: 80 })}><span className="num font-semibold text-text">{stats.strong}</span> ab 80 %</button>
        <button className="hover:text-text cursor-pointer" onClick={() => setFilters({ publishedWithinDays: 3 })}><span className="num font-semibold text-text">{stats.fresh}</span> neu (3 Tage)</button>
        <span><span className="num font-semibold text-text">{stats.avg}</span> % Ø Match</span>
        <Link className="hover:text-text" href="/gespeichert/"><span className="num font-semibold text-text">{saved}</span> gespeichert</Link>
        <Link className="hover:text-text" href="/bewerbungen/"><span className="num font-semibold text-text">{open}</span> laufende Bewerbungen</Link>
      </div>
    </div>
  );
}

export default function Dashboard() {
  return (
    <div className="flex h-full flex-col">
      <Summary />
      <div className="min-h-0 flex-1"><MapListView title="Dashboard" /></div>
    </div>
  );
}
