"use client";

import { useMemo, type ReactNode } from "react";
import { conceptLabel } from "@core/taxonomy.ts";
import { useStore } from "@/lib/store";
import { useScoredJobs } from "@/lib/jobs";
import { demandedSkillStats, missingSkillStats } from "@/lib/assistant";
import { Empty, PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

interface Row { label: string; value: number; color?: string; note?: string }

/** Horizontale Balken mit direkter Beschriftung; eine Farbe, Wert rechts. */
function Bars({ rows, unit = "", max }: { rows: Row[]; unit?: string; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-[13px] text-muted">Noch keine Daten.</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="group grid grid-cols-[minmax(0,42%)_1fr_auto] items-center gap-3 text-[13px]" title={`${r.label}: ${r.value}${unit}${r.note ? ` – ${r.note}` : ""}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-2 rounded-r-[4px] bg-surface-2"><span className="block h-full rounded-r-[4px] transition-opacity duration-150 group-hover:opacity-80" style={{ width: `${Math.max(1.5, (r.value / top) * 100)}%`, background: r.color ?? "var(--accent)" }} /></span>
          <span className="num w-12 text-right text-xs text-muted">{r.value}{unit}</span>
        </li>
      ))}
    </ul>
  );
}

/** Säulen für Zeitreihen und Verteilungen. */
function Columns({ rows, height = 120 }: { rows: Row[]; height?: number }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="flex items-end gap-[2px]" style={{ height: height + 34 }} role="img" aria-label={rows.map((r) => `${r.label}: ${r.value}`).join(", ")}>
      {rows.map((r) => (
        <div key={r.label} className="group flex min-w-0 flex-1 flex-col items-center justify-end" title={`${r.label}: ${r.value}${r.note ? ` – ${r.note}` : ""}`}>
          <span className="num mb-1 text-[11px] text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100">{r.value}</span>
          <span className="w-full max-w-10 rounded-t-[4px] transition-opacity duration-150 group-hover:opacity-80" style={{ height: Math.max(r.value ? 3 : 1, (r.value / top) * height), background: r.value ? r.color ?? "var(--accent)" : "var(--border)" }} />
          <span className="num mt-1.5 w-full truncate text-center text-[10px] text-muted">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-0.5 text-[26px] font-semibold leading-none">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function Panel({ title, note, children, wide = false }: { title: string; note?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`border-t border-border pt-4 ${wide ? "md:col-span-2" : ""}`}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const count = (items: (string | undefined)[], n = 8): Row[] => {
  const m = new Map<string, number>();
  for (const i of items) if (i) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, n);
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–");
const annual = (v: number, period?: string) => (period === "month" ? v * 13 : period === "hour" ? v * 2080 : v);

export default function StatsPage() {
  const t = useT();
  const all = useScoredJobs(), interactions = useStore((s) => s.interactions), apps = useStore((s) => s.applications);
  const s = useMemo(() => {
    const list = all.filter((x) => !x.job.isSample && x.job.status === "active");
    const now = Date.now(), week = 7 * 864e5;
    const weeks: Row[] = Array.from({ length: 8 }, (_, i) => {
      const start = now - (8 - i) * week, end = start + week;
      const d = new Date(end);
      return { label: `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.`, value: list.filter((x) => { const ts = new Date(x.job.publishedAt ?? x.job.firstSeenAt).getTime(); return ts > start && ts <= end; }).length, note: "Woche bis zu diesem Datum" };
    });
    const bands: Row[] = [
      { label: "< 50", value: 0, color: "var(--score-none)" }, { label: "50–64", value: 0, color: "var(--score-low)" },
      { label: "65–79", value: 0, color: "var(--score-mid)" }, { label: "80–89", value: 0, color: "var(--score-high)" }, { label: "90–100", value: 0, color: "var(--score-top)" },
    ];
    for (const x of list) bands[x.match.score >= 90 ? 4 : x.match.score >= 80 ? 3 : x.match.score >= 65 ? 2 : x.match.score >= 50 ? 1 : 0].value++;
    const salaries = list.filter((x) => x.job.salaryMin && (!x.job.salaryCurrency || x.job.salaryCurrency === "CHF")).map((x) => annual(((x.job.salaryMin ?? 0) + (x.job.salaryMax ?? x.job.salaryMin ?? 0)) / 2, x.job.salaryPeriod));
    const salaryBins: Row[] = ["< 60", "60–80", "80–100", "100–120", "120–150", "> 150"].map((label) => ({ label, value: 0, note: "Tausend CHF brutto pro Jahr" }));
    for (const v of salaries) salaryBins[v < 60e3 ? 0 : v < 80e3 ? 1 : v < 100e3 ? 2 : v < 120e3 ? 3 : v < 150e3 ? 4 : 5].value++;
    const applied = apps.filter((a) => a.appliedAt || !["interesting", "saved", "preparing"].includes(a.status));
    const invited = applied.filter((a) => ["interview", "second", "offer"].includes(a.status));
    const rejected = applied.filter((a) => a.status === "rejected");
    return {
      list, weeks, bands, salaries, salaryBins,
      avg: list.length ? Math.round(list.reduce((n, x) => n + x.match.score, 0) / list.length) : 0,
      newWeek: weeks[7].value,
      best: list.slice(0, 5),
      industries: count(list.map((x) => (x.job.industry ? conceptLabel(x.job.industry) : undefined))),
      regions: count(list.map((x) => (x.job.remote === "remote" && !x.job.city ? "Remote" : x.job.city ?? x.job.canton))),
      companies: count(list.map((x) => x.job.company)),
      demanded: demandedSkillStats(list).slice(0, 10).map((d) => ({ label: d.label, value: d.count })),
      missing: missingSkillStats(list).slice(0, 8).map((d) => ({ label: d.label, value: d.count })),
      saved: Object.values(interactions).filter((i) => i.saved).length,
      applied, invited, rejected,
      responded: applied.filter((a) => ["interview", "second", "offer", "rejected"].includes(a.status)),
      noIndustry: list.filter((x) => !x.job.industry).length,
    };
  }, [all, interactions, apps]);
  const open = useStore((st) => st.open);

  if (!s.list.length) return <div className="mx-auto max-w-[900px] px-4 py-6 md:px-8"><PageHeader title={t("Statistiken")} /><Empty title="Noch keine Stellen geladen">Starte eine Jobsuche – danach erscheinen hier die Auswertungen.</Empty></div>;

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-6 md:px-8">
      <PageHeader title={t("Statistiken")} sub="Alle Zahlen stammen aus den tatsächlich geladenen, aktiven Stellen und deinen eigenen Einträgen. Beispieldaten sind ausgeschlossen." />
      <div className="grid grid-cols-2 gap-x-8 gap-y-6 pb-8 sm:grid-cols-4">
        <Stat label="Aktive Stellen" value={s.list.length} sub={`${s.newWeek} neu in den letzten 7 Tagen`} />
        <Stat label="Ø Match-Score" value={<>{s.avg}<span className="text-base font-normal text-muted"> %</span></>} sub={`${s.bands[3].value + s.bands[4].value} Stellen ab 80 %`} />
        <Stat label="Gespeichert" value={s.saved} />
        <Stat label="Bewerbungen" value={s.applied.length} sub={s.applied.length ? `${s.invited.length} Einladung(en), ${s.rejected.length} Absage(n)` : "noch keine versendet"} />
      </div>

      <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
        <Panel title="Neue Stellen pro Woche" note="Nach Veröffentlichungsdatum, letzte acht Wochen."><Columns rows={s.weeks} /></Panel>
        <Panel title="Verteilung der Match-Scores" note="Farben entsprechen der Score-Skala der Karte."><Columns rows={s.bands} /></Panel>

        <Panel title="Beste Matches" wide>
          <ol className="divide-y divide-border text-[13px]">
            {s.best.map((x) => (
              <li key={x.job.id}><button className="flex w-full items-center gap-3 py-1.5 text-left hover:bg-surface-2 cursor-pointer" onClick={() => open(x.job.id)}>
                <span className="num w-10 font-semibold">{x.match.score}</span><span className="min-w-0 flex-1 truncate">{x.job.title}</span><span className="hidden truncate text-muted sm:block">{x.job.company} · {x.job.location}</span>
              </button></li>
            ))}
          </ol>
        </Panel>

        <Panel title="Häufigste Unternehmen"><Bars rows={s.companies} /></Panel>
        <Panel title="Häufigste Regionen"><Bars rows={s.regions} /></Panel>
        <Panel title="Häufigste Branchen" note={s.noIndustry ? `Bei ${s.noIndustry} Stellen liess sich keine Branche erkennen.` : undefined}><Bars rows={s.industries} /></Panel>
        <Panel title="Gehaltsverteilung" note={`Nur Stellen mit veröffentlichtem Gehalt in CHF: ${s.salaries.length} von ${s.list.length}. In Tausend CHF brutto pro Jahr.`}>
          {s.salaries.length ? <Columns rows={s.salaryBins} height={90} /> : <p className="text-[13px] text-muted">Keine der geladenen Anzeigen nennt ein Gehalt. Es werden keine Gehälter geschätzt.</p>}
        </Panel>
        <Panel title="Am häufigsten verlangte Kompetenzfelder" note="Anzahl Stellen, in denen das Feld erkannt wurde."><Bars rows={s.demanded} /></Panel>
        <Panel title="Kompetenzen, die deine Chancen verbessern würden" note="In Stellen ab 50 % Match verlangt, im Profil aber nicht erkennbar.">
          {s.missing.length ? <Bars rows={s.missing} /> : <p className="text-[13px] text-muted">Keine Lücken in den erkannten Kompetenzfeldern.</p>}
        </Panel>

        <Panel title="Bewerbungen" wide note="Quoten beziehen sich auf versendete Bewerbungen.">
          <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
            <Stat label="Versendet" value={s.applied.length} />
            <Stat label="Antwortquote" value={pct(s.responded.length, s.applied.length)} sub={`${s.responded.length} mit Rückmeldung`} />
            <Stat label="Einladungsquote" value={pct(s.invited.length, s.applied.length)} sub={`${s.invited.length} Gespräch(e)`} />
            <Stat label="Absagequote" value={pct(s.rejected.length, s.applied.length)} sub={`${s.rejected.length} Absage(n)`} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
