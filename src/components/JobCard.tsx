"use client";

import { useEffect, useRef } from "react";
import { Bookmark, BookmarkCheck, MapPin, TriangleAlert } from "lucide-react";
import { REMOTE_LABEL } from "@core/matching.ts";
import { useStore } from "@/lib/store";
import { fmtAgo, fmtSalary, fmtWorkload, isNew, type Scored } from "@/lib/jobs";
import { CompanyLogo, Empty, ScoreBadge, SkeletonList } from "./ui";

export function SaveButton({ scored, withLabel = false }: { scored: Scored; withLabel?: boolean }) {
  const saved = useStore((s) => !!s.interactions[scored.job.id]?.saved);
  const toggle = useStore((s) => s.toggleSave);
  return (
    <button type="button" aria-pressed={saved} aria-label={saved ? "Nicht mehr merken" : "Merken"} title={saved ? "Gespeichert" : "Merken"}
      onClick={(e) => { e.stopPropagation(); toggle(scored.job); }}
      className={`btn ${withLabel ? "" : "btn-icon btn-ghost"} ${saved ? "!text-accent" : ""}`}>
      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}{withLabel && (saved ? "Gespeichert" : "Merken")}
    </button>
  );
}

export function JobMeta({ scored, compact = false }: { scored: Scored; compact?: boolean }) {
  const { job: j, match: m } = scored;
  const items = [
    fmtWorkload(j), j.remote !== "unknown" ? REMOTE_LABEL[j.remote] : undefined, fmtSalary(j),
    m.commuteMinutes !== undefined && j.remote !== "remote" ? `ca. ${m.commuteMinutes} Min.` : undefined,
  ].filter(Boolean);
  return (
    <p className="text-xs text-muted truncate">
      {items.join(" · ")}{items.length > 0 && !compact ? " · " : ""}{!compact && fmtAgo(j.publishedAt ?? j.firstSeenAt)}
    </p>
  );
}

export function JobCard({ scored, selected, onHover }: { scored: Scored; selected?: boolean; onHover?: (id?: string) => void }) {
  const { job: j, match: m } = scored;
  const open = useStore((s) => s.open);
  const viewed = useStore((s) => !!s.interactions[j.id]?.viewedAt);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [selected]);
  return (
    <div ref={ref} role="button" tabIndex={0} onClick={() => open(j.id)} onKeyDown={(e) => { if (e.key === "Enter") open(j.id); }}
      onMouseEnter={() => onHover?.(j.id)} onMouseLeave={() => onHover?.(undefined)}
      className={`group flex gap-3 px-4 py-3 cursor-pointer border-l-2 transition-colors duration-150 ${selected ? "border-l-accent bg-accent-soft/50" : "border-l-transparent hover:bg-surface-2/60"}`}>
      <ScoreBadge score={m.score} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className={`min-w-0 flex-1 text-[13.5px] leading-snug ${viewed ? "font-medium text-muted" : "font-semibold"}`}>
            {j.title}
            {isNew(j) && <span className="ml-1.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-accent">Neu</span>}
            {j.isSample && <span className="ml-1.5 chip !h-4 !px-1.5 !text-[10px] align-middle">Beispiel</span>}
          </h3>
          <span className="-mr-2 -mt-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100 transition-opacity"><SaveButton scored={scored} /></span>
        </div>
        <p className="mt-0.5 text-[13px] text-muted truncate">{j.company} <span className="text-faint">·</span> <MapPin size={11} className="inline -mt-0.5" /> {j.city ?? j.location}</p>
        <div className="mt-1"><JobMeta scored={scored} /></div>
        {scored.flags && (
          <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Abweichungen von deiner Suche">
            {scored.flags.map((fl) => <li key={fl} className="rounded border border-score-low/50 bg-score-low/10 px-1.5 py-0.5 text-[11px] leading-tight text-text"><TriangleAlert size={10} className="mr-1 inline -mt-0.5 text-score-low" />{fl}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

export function JobList({ items, loading, empty, selectedId, onHover, limit = 150 }: { items: Scored[]; loading?: boolean; empty?: React.ReactNode; selectedId?: string; onHover?: (id?: string) => void; limit?: number }) {
  if (loading && !items.length) return <SkeletonList rows={7} />;
  if (!items.length) return <>{empty ?? <Empty title="Keine Stellen gefunden">Passe die Filter an oder starte eine neue Suche.</Empty>}</>;
  return (
    <div className="divide-y divide-border">
      {items.slice(0, limit).map((s) => <JobCard key={s.job.id} scored={s} selected={s.job.id === selectedId} onHover={onHover} />)}
      {items.length > limit && <p className="px-4 py-3 text-xs text-muted">Die besten {limit} von {items.length} Stellen werden angezeigt. Schränke die Filter ein, um weitere zu sehen.</p>}
    </div>
  );
}

/** Kompakte Karte für das Karten-Popup. */
export function PopupCard({ scored }: { scored: Scored }) {
  const { job: j, match: m } = scored;
  const open = useStore((s) => s.open);
  return (
    <div className="w-[280px] p-3">
      <div className="flex gap-2.5">
        <CompanyLogo name={j.company} src={j.companyLogo} size={36} />
        <div className="min-w-0 flex-1 pr-4">
          <p className="text-[13px] font-semibold leading-snug">{j.title}</p>
          <p className="text-xs text-muted truncate">{j.company} · {j.city ?? j.location}</p>
        </div>
        <ScoreBadge score={m.score} size="sm" />
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {[
          ["Gehalt", fmtSalary(j) ?? "nicht angegeben"], ["Pensum", fmtWorkload(j) ?? "nicht angegeben"],
          ["Arbeitsmodell", REMOTE_LABEL[j.remote]], ["Veröffentlicht", fmtAgo(j.publishedAt ?? j.firstSeenAt)],
          ["Pendelzeit", j.remote === "remote" ? "entfällt" : m.commuteMinutes !== undefined ? `ca. ${m.commuteMinutes} Min.` : "unbekannt"],
          ["Quelle", j.isSample ? "Beispieldaten" : j.sources.map((s) => s.sourceName).join(", ")],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="text-faint">{k}</dt><dd className="truncate" title={v}>{v}</dd></div>
        ))}
      </dl>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary flex-1" onClick={() => open(j.id)}>Details anzeigen</button>
        <SaveButton scored={scored} withLabel />
      </div>
    </div>
  );
}
