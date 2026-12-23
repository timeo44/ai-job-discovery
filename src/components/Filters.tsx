"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { ContractType, EducationLevel, RemoteType, Seniority } from "@core/types.ts";
import { INDUSTRY_CONCEPTS, conceptLabel } from "@core/taxonomy.ts";
import { ADAPTERS } from "@core/sources.ts";
import { useStore } from "@/lib/store";
import { activeFilterCount } from "@/lib/jobs";
import { Field, MultiChips } from "./ui";

export const REMOTE_OPTS: { id: RemoteType; label: string }[] = [{ id: "remote", label: "Remote" }, { id: "hybrid", label: "Hybrid" }, { id: "onsite", label: "Vor Ort" }];
export const CONTRACT_OPTS: { id: ContractType; label: string }[] = [{ id: "permanent", label: "Festanstellung" }, { id: "temporary", label: "Befristet" }, { id: "internship", label: "Praktikum" }, { id: "trainee", label: "Trainee-Programm" }];
export const SENIORITY_OPTS: { id: Seniority; label: string }[] = [{ id: "entry", label: "Berufseinstieg" }, { id: "junior", label: "Junior" }, { id: "mid", label: "Mid-Level" }, { id: "senior", label: "Senior" }, { id: "lead", label: "Leitung" }];
export const EDU_OPTS: { id: EducationLevel; label: string }[] = [{ id: "apprenticeship", label: "Berufslehre (EFZ)" }, { id: "hf", label: "Höhere Berufsbildung" }, { id: "bachelor", label: "Bachelor" }, { id: "master", label: "Master" }, { id: "phd", label: "Doktorat" }];

const numOrUndef = (v: string) => (v === "" ? undefined : Number(v));

/** Suchleiste mit natürlicher Sprache. Erkannte Kriterien werden als Chips gezeigt. */
export function SearchBar({ autoFocus = false }: { autoFocus?: boolean }) {
  const applyQuery = useStore((s) => s.applyQuery), understood = useStore((s) => s.understood), reset = useStore((s) => s.resetFilters);
  const setOpen = useStore((s) => s.setFiltersOpen), filtersOpen = useStore((s) => s.filtersOpen), count = useStore((s) => activeFilterCount(s.filters));
  const [text, setText] = useState("");
  return (
    <div className="min-w-0 flex-1">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); applyQuery(text); }}>
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input autoFocus={autoFocus} value={text} onChange={(e) => setText(e.target.value)} className="input !h-9 !pl-8 !pr-8"
            placeholder="z. B. «Junior-Jobs in Digitalisierung innerhalb von 45 Minuten, mindestens 80 % Match»" aria-label="Jobsuche in natürlicher Sprache" />
          {(text || count > 0) && <button type="button" aria-label="Suche zurücksetzen" onClick={() => { setText(""); reset(); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-text cursor-pointer"><X size={15} /></button>}
        </div>
        <button type="submit" className="btn btn-primary !h-9"><Sparkles size={14} /><span className="max-sm:hidden">Suchen</span></button>
        <button type="button" aria-pressed={filtersOpen} onClick={() => setOpen(!filtersOpen)} className={`btn !h-9 ${count ? "!border-text" : ""}`}>
          <SlidersHorizontal size={14} /><span className="max-sm:hidden">Filter</span>{count > 0 && <span className="num text-xs">{count}</span>}
        </button>
      </form>
      {understood.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>Verstanden:</span>{understood.map((u) => <span key={u} className="chip chip-on">{u}</span>)}
        </div>
      )}
    </div>
  );
}

export function FilterPanel() {
  const f = useStore((s) => s.filters), set = useStore((s) => s.setFilters), reset = useStore((s) => s.resetFilters);
  const jobs = useStore((s) => s.jobs), agents = useStore((s) => s.agents), update = useStore((s) => s.update), toast = useStore((s) => s.toast);
  const sources = useMemo(() => {
    const ids = new Set(jobs.flatMap((j) => j.sources.map((s) => s.sourceId)));
    return ADAPTERS.filter((a) => ids.has(a.id)).map((a) => ({ id: a.id, label: a.name }));
  }, [jobs]);
  const saveAgent = () => {
    const name = window.prompt("Name für diesen Suchauftrag:", "Mein Suchauftrag");
    if (!name) return;
    update("agents", [{ id: crypto.randomUUID(), name, filters: f, createdAt: new Date().toISOString() }, ...agents]);
    toast("Suchauftrag gespeichert", "success");
  };
  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Suchbegriff" className="col-span-2"><input className="input" value={f.query} onChange={(e) => set({ query: e.target.value })} placeholder="Volltext" /></Field>
        <Field label="Berufsbezeichnung"><input className="input" value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Unternehmen"><input className="input" value={f.company} onChange={(e) => set({ company: e.target.value })} /></Field>
        <Field label="Branche" className="col-span-2">
          <select className="input" value={f.industry} onChange={(e) => set({ industry: e.target.value })}>
            <option value="">Alle Branchen</option>
            {INDUSTRY_CONCEPTS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Standort"><input className="input" value={f.location} onChange={(e) => set({ location: e.target.value })} placeholder="Ort oder Kanton" /></Field>
        <Field label="Radius (km)" hint={f.location ? `um ${f.location}` : "um deinen Wohnort"}><input type="number" min={0} className="input num" value={f.radiusKm ?? ""} onChange={(e) => set({ radiusKm: numOrUndef(e.target.value) })} /></Field>
        <Field label="Max. Pendelzeit (Min.)"><input type="number" min={0} step={5} className="input num" value={f.maxCommuteMinutes ?? ""} onChange={(e) => set({ maxCommuteMinutes: numOrUndef(e.target.value) })} /></Field>
        <Field label="Mindestgehalt (CHF/Jahr)" hint="Stellen ohne Lohnangabe bleiben sichtbar"><input type="number" min={0} step={5000} className="input num" value={f.salaryMin ?? ""} onChange={(e) => set({ salaryMin: numOrUndef(e.target.value) })} /></Field>
        <Field label="Pensum von (%)"><input type="number" min={10} max={100} step={10} className="input num" value={f.workloadMin ?? ""} onChange={(e) => set({ workloadMin: numOrUndef(e.target.value) })} /></Field>
        <Field label="Pensum bis (%)"><input type="number" min={10} max={100} step={10} className="input num" value={f.workloadMax ?? ""} onChange={(e) => set({ workloadMax: numOrUndef(e.target.value) })} /></Field>
      </div>
      <div><span className="label">Mindest-Match-Score: <span className="num text-text">{f.minScore ?? 0} %</span></span>
        <input type="range" min={0} max={95} step={5} value={f.minScore ?? 0} onChange={(e) => set({ minScore: Number(e.target.value) || undefined })} className="w-full accent-[var(--accent)]" aria-label="Mindest-Match-Score" />
      </div>
      <div><span className="label">Homeoffice / Arbeitsmodell</span><MultiChips options={REMOTE_OPTS} value={f.remote} onChange={(remote) => set({ remote })} /></div>
      <div><span className="label">Vertragsart</span><MultiChips options={CONTRACT_OPTS} value={f.contracts} onChange={(contracts) => set({ contracts })} /></div>
      <div><span className="label">Erfahrungsstufe</span><MultiChips options={SENIORITY_OPTS} value={f.seniorities} onChange={(seniorities) => set({ seniorities })} /></div>
      <div><span className="label">Verlangte Sprachen</span><MultiChips options={["Deutsch", "Englisch", "Französisch", "Italienisch"].map((l) => ({ id: l, label: l }))} value={f.languages} onChange={(languages) => set({ languages })} /></div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ausbildung höchstens verlangt">
          <select className="input" value={f.education ?? ""} onChange={(e) => set({ education: (e.target.value || undefined) as EducationLevel | undefined })}>
            <option value="">Beliebig</option>{EDU_OPTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Veröffentlicht">
          <select className="input" value={f.publishedWithinDays ?? ""} onChange={(e) => set({ publishedWithinDays: numOrUndef(e.target.value) })}>
            <option value="">Jederzeit</option><option value="1">Heute</option><option value="3">Letzte 3 Tage</option><option value="7">Letzte 7 Tage</option><option value="30">Letzte 30 Tage</option>
          </select>
        </Field>
      </div>
      {sources.length > 0 && <div><span className="label">Jobplattform / Quelle</span><MultiChips options={sources} value={f.sources} onChange={(s) => set({ sources: s })} /></div>}
      {f.concepts.length > 0 && (
        <div><span className="label">Tätigkeitsbereiche (aus KI-Suche)</span>
          <div className="flex flex-wrap gap-1.5">{f.concepts.map((c) => <button key={c} className="chip chip-on cursor-pointer" onClick={() => set({ concepts: f.concepts.filter((x) => x !== c) })}>{conceptLabel(c)} <X size={11} /></button>)}</div>
        </div>
      )}
      <label className="flex cursor-pointer items-start gap-2 border-t border-border pt-4 text-[13px]">
        <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" checked={!!f.strict} onChange={(e) => set({ strict: e.target.checked || undefined })} />
        <span>Nur exakte Treffer<span className="block text-xs text-muted">Aus: Stellen, die bei Gehalt, Pensum, Stufe, Distanz oder Thema abweichen, bleiben sichtbar und werden gekennzeichnet.</span></span>
      </label>
      <div className="flex gap-2 border-t border-border pt-4">
        <button className="btn flex-1" onClick={reset}>Zurücksetzen</button>
        <button className="btn flex-1" onClick={saveAgent} disabled={activeFilterCount(f) === 0}>Als Suchauftrag speichern</button>
      </div>
    </div>
  );
}
