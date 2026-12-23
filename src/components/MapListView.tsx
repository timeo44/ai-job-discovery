"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { List, Map as MapIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import { useFilteredJobs, useHome, type Scored } from "@/lib/jobs";
import { useT } from "@/lib/i18n";
import { SearchBar } from "./Filters";
import { JobList } from "./JobCard";
import { Empty } from "./ui";
import type { Bounds } from "./JobMap";

const JobMap = dynamic(() => import("./JobMap"), { ssr: false, loading: () => <div className="skeleton h-full w-full !rounded-none" /> });

export function EmptyJobs() {
  const run = useStore((s) => s.runSearch), searching = useStore((s) => s.searching), total = useStore((s) => s.jobs.length);
  const reset = useStore((s) => s.resetFilters), update = useStore((s) => s.update);
  if (total > 0) return <Empty title="Keine Stelle passt zu diesen Filtern" action={<button className="btn" onClick={reset}>Filter zurücksetzen</button>}>Lockere einzelne Kriterien, z. B. Pendelzeit oder Mindest-Match.</Empty>;
  return (
    <Empty title="Noch keine Stellen geladen" action={<><button className="btn btn-primary" onClick={() => run()} disabled={searching}>{searching ? "Suche läuft …" : "Live-Quellen abrufen"}</button><button className="btn" onClick={() => update("settings", (s) => ({ ...s, showSamples: true }))}>Beispieldaten laden</button></>}>
      Die Suche fragt die aktivierten Quellen ab. Beispieldaten sind frei erfunden und klar als solche markiert.
    </Empty>
  );
}

/** Synchronisierte Karte + Liste. `wideMap` = Kartenansicht mit schmaler Liste. */
export default function MapListView({ title, wideMap = false }: { title: string; wideMap?: boolean }) {
  const t = useT();
  const filtered = useFilteredJobs(), home = useHome();
  const filters = useStore((s) => s.filters), prefs = useStore((s) => s.prefs), searching = useStore((s) => s.searching);
  const selectedId = useStore((s) => s.selectedJobId), select = useStore((s) => s.select);
  const [bounds, setBounds] = useState<Bounds | undefined>();
  const [follow, setFollow] = useState(wideMap);
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [hovered, setHovered] = useState<string | undefined>();
  const [mobileView, setMobileView] = useState<"map" | "list">("map");

  const remote = useMemo(() => filtered.filter((s) => s.job.lat === undefined), [filtered]);
  const located = useMemo(() => filtered.filter((s) => s.job.lat !== undefined), [filtered]);
  const list: Scored[] = useMemo(() => {
    if (remoteOnly) return remote;
    if (!follow || !bounds) return filtered;
    return filtered.filter((s) => s.job.lat === undefined ? false : s.job.lng! >= bounds.west && s.job.lng! <= bounds.east && s.job.lat! >= bounds.south && s.job.lat! <= bounds.north);
  }, [filtered, follow, bounds, remote, remoteOnly]);
  const radiusKm = filters.radiusKm ?? prefs.maxCommuteKm;
  const fitKey = JSON.stringify(filters);

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-border px-4 py-3 md:pr-24">
        <div className="flex items-center gap-3">
          <h1 className="hidden text-[15px] font-semibold lg:block">{t(title)}</h1>
          <SearchBar />
        </div>
      </div>
      <div className="flex shrink-0 border-b border-border md:hidden" role="tablist">
        {([["map", "Karte", MapIcon], ["list", "Liste", List]] as const).map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={mobileView === id} onClick={() => setMobileView(id)} className={`flex h-10 flex-1 items-center justify-center gap-1.5 text-[13px] ${mobileView === id ? "border-b-2 border-text font-medium" : "text-muted"}`}><Icon size={14} />{t(label)}{id === "list" && <span className="num text-xs text-faint">{list.length}</span>}</button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={`min-w-0 flex-1 ${mobileView === "map" ? "" : "max-md:hidden"}`}>
          <JobMap items={located} home={home} radiusKm={radiusKm} selectedId={selectedId} hoveredId={hovered} onSelect={select} onBounds={setBounds} fitKey={fitKey}
            remoteCount={remote.length} remoteActive={remoteOnly} onRemoteClick={() => { setRemoteOnly(!remoteOnly); setMobileView("list"); }} />
        </div>
        <aside className={`flex w-full flex-col border-l border-border bg-surface md:w-[380px] ${wideMap ? "xl:w-[400px]" : "lg:w-[420px]"} ${mobileView === "list" ? "" : "max-md:hidden"}`}>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <p className="text-[13px]"><span className="num font-semibold">{list.length}</span> <span className="text-muted">{remoteOnly ? "Remote-Stellen" : t("Stellen")} · {(filters.concepts.length || filters.terms?.length ? "Exakte Treffer zuerst, dann nach Relevanz" : t("Sortiert nach Match-Score"))}</span>{list.some((x) => x.flags) && <span className="text-muted"> · <span className="num">{list.filter((x) => x.flags).length}</span> mit Abweichung</span>}</p>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted max-md:hidden" title="Liste zeigt nur Stellen im sichtbaren Kartenausschnitt">
              <input type="checkbox" className="accent-[var(--accent)]" checked={follow && !remoteOnly} disabled={remoteOnly} onChange={(e) => setFollow(e.target.checked)} />Kartenausschnitt
            </label>
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <JobList items={list} loading={searching} selectedId={selectedId} onHover={setHovered} empty={<EmptyJobs />} />
          </div>
        </aside>
      </div>
    </div>
  );
}
