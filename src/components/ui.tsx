"use client";

import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Importance } from "@core/types.ts";
import { scoreBand } from "@core/matching.ts";

const BAND_BG: Record<string, string> = {
  top: "bg-score-top text-white", high: "bg-score-high text-white", mid: "bg-score-mid text-[#2a2100]",
  low: "bg-score-low text-white", none: "bg-score-none text-white",
};

export function ScoreBadge({ score, size = "md" }: { score: number; size?: "sm" | "md" | "lg" }) {
  const cls = size === "lg" ? "h-14 w-14 text-xl rounded-xl" : size === "sm" ? "h-6 min-w-9 px-1 text-[11px] rounded-md" : "h-9 w-11 text-sm rounded-lg";
  return (
    <span className={`num inline-grid place-items-center font-semibold shrink-0 ${cls} ${BAND_BG[scoreBand(score)]}`} title={`Match-Score ${score} %`}>
      {score}{size === "lg" && <span className="sr-only"> Prozent</span>}
    </span>
  );
}

export function ScoreBar({ score, label, note }: { score: number | null; label: string; note?: string }) {
  return (
    <div title={note}>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span>{label}</span>
        <span className={`num ${score === null ? "text-faint text-xs" : "font-medium"}`}>{score === null ? "nicht bewertet" : `${score} %`}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-surface-2 overflow-hidden">
        {score !== null && <div className={`h-full rounded-full ${BAND_BG[scoreBand(score)].split(" ")[0]}`} style={{ width: `${score}%`, transition: "width 300ms ease-out" }} />}
      </div>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

export function CompanyLogo({ name, src, size = 36 }: { name: string; src?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initials = name.replace(/\(.*?\)/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} onError={() => setBroken(true)} className="rounded-lg border border-border bg-white object-contain shrink-0" style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className="grid place-items-center rounded-lg bg-surface-2 text-muted font-semibold shrink-0 border border-border" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials || "?"}
    </span>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  );
}

export function TagInput({ value, onChange, placeholder, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; suggestions?: string[] }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const items = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (!items.length) return;
    const lower = new Set(value.map((v) => v.toLowerCase()));
    onChange([...value, ...items.filter((i) => !lower.has(i.toLowerCase()))]);
    setDraft("");
  };
  const open = suggestions.filter((s) => !value.includes(s) && (!draft || s.toLowerCase().includes(draft.toLowerCase()))).slice(0, 6);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 rounded-ctl border border-border bg-surface p-1.5 focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-soft)] transition-colors">
        {value.map((v) => (
          <span key={v} className="chip !h-6 !bg-surface-2 !text-text">
            {v}
            <button type="button" aria-label={`${v} entfernen`} onClick={() => onChange(value.filter((x) => x !== v))} className="text-faint hover:text-danger cursor-pointer"><X size={12} /></button>
          </span>
        ))}
        <input
          value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={value.length ? "" : placeholder ?? "Eingeben, Enter drücken"}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(draft); }
            else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => add(draft)}
          className="min-w-28 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-faint h-6"
        />
      </div>
      {open.length > 0 && suggestions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {open.map((s) => <button type="button" key={s} onClick={() => add(s)} className="chip hover:!text-text cursor-pointer">+ {s}</button>)}
        </div>
      )}
    </div>
  );
}

export const IMPORTANCE: { id: Importance; label: string }[] = [
  { id: "required", label: "Zwingend erforderlich" }, { id: "very", label: "Sehr wichtig" }, { id: "important", label: "Wichtig" },
  { id: "optional", label: "Optional" }, { id: "unimportant", label: "Unwichtig" }, { id: "exclusion", label: "Ausschlusskriterium" },
];

export function ImportanceSelect({ value, onChange, exclusion = false }: { value: Importance; onChange: (v: Importance) => void; exclusion?: boolean }) {
  const opts = exclusion ? IMPORTANCE.filter((i) => i.id === "exclusion" || i.id === "unimportant") : IMPORTANCE.filter((i) => i.id !== "exclusion");
  return (
    <select aria-label="Gewichtung" className={`input !h-7 !w-auto !text-xs ${value === "required" || value === "exclusion" ? "!border-text font-medium" : "text-muted"}`} value={value} onChange={(e) => onChange(e.target.value as Importance)}>
      {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-start justify-between gap-4 py-2 cursor-pointer">
      <span><span className="block text-[13px]">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-150 cursor-pointer ${checked ? "bg-accent" : "bg-border-strong"}`}>
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-150 ${checked ? "translate-x-4" : ""}`} />
      </button>
    </label>
  );
}

export function MultiChips<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return <button type="button" key={o.id} aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])} className={`chip cursor-pointer !h-7 !px-2.5 ${on ? "chip-on" : "hover:!text-text"}`}>{o.label}</button>;
      })}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-sm text-[13px] text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export function SkeletonList({ rows = 5 }: { rows?: number }) {
  return (
    <div className="p-3 space-y-3" aria-busy="true" aria-label="Lädt">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <div className="skeleton h-9 w-11" />
          <div className="flex-1 space-y-2"><div className="skeleton h-3.5 w-3/4" /><div className="skeleton h-3 w-1/2" /></div>
        </div>
      ))}
    </div>
  );
}

/** Rechts einfahrendes Panel (Desktop) bzw. Bottom Sheet (Mobile). */
export function Sheet({ open, onClose, children, wide = false, label }: { open: boolean; onClose: () => void; children: ReactNode; wide?: boolean; label: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className={`absolute bg-surface shadow-float flex flex-col
        inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl anim-sheet
        md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:rounded-none md:border-l md:border-border md:anim-slide ${wide ? "md:w-[760px]" : "md:w-[440px]"}`}>
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border-strong md:hidden" />
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-5">
      <div>
        <h1 className="text-[22px] font-semibold leading-tight">{title}</h1>
        {sub && <p className="mt-1 text-[13px] text-muted max-w-2xl">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Section({ title, hint, children, aside }: { title: string; hint?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-3 border-t border-border py-6 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-xs text-muted leading-relaxed">{hint}</p>}
        {aside}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

export function MethodNote({ method }: { method: "ki" | "regeln" }) {
  return <span className="chip" title={method === "ki" ? "Vom konfigurierten KI-Dienst erstellt" : "Lokal mit festen Regeln erstellt – ohne KI-Dienst"}>{method === "ki" ? "KI-Dienst" : "Regelbasiert, ohne KI"}</span>;
}
