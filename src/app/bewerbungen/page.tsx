"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Plus, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { APP_STATUSES, uid, type Application, type AppStatus } from "@/lib/repo";
import { fmtDate } from "@/lib/jobs";
import { Empty, Field, PageHeader, Sheet } from "@/components/ui";
import { useT } from "@/lib/i18n";

function Card({ app, onOpen, score }: { app: Application; onOpen: () => void; score?: number }) {
  const due = app.reminderAt && app.reminderAt <= new Date().toISOString().slice(0, 10);
  return (
    <button
      draggable
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", app.id); e.dataTransfer.effectAllowed = "move"; }}
      onClick={onOpen}
      className="block w-full cursor-grab rounded-ctl border border-border bg-surface p-2.5 text-left transition-colors duration-150 hover:border-border-strong active:cursor-grabbing"
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{app.job.title}</span>
        {score !== undefined && <span className="num text-xs text-muted">{score}</span>}
      </span>
      <span className="mt-0.5 block truncate text-xs text-muted">{app.job.company}{app.job.location ? ` · ${app.job.location}` : ""}</span>
      {(app.appliedAt || app.reminderAt) && (
        <span className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-muted">
          {app.appliedAt && <span>beworben <span className="num">{fmtDate(app.appliedAt)}</span></span>}
          {app.reminderAt && <span className={due ? "font-medium text-danger" : ""}>Erinnerung <span className="num">{fmtDate(app.reminderAt)}</span></span>}
        </span>
      )}
    </button>
  );
}

function Editor({ app, onClose }: { app: Application; onClose: () => void }) {
  const patch = useStore((s) => s.patchApplication), remove = useStore((s) => s.removeApplication), open = useStore((s) => s.open);
  const jobExists = useStore((s) => s.jobs.some((j) => j.id === app.jobId));
  const set = (p: Partial<Application>) => patch(app.id, p);
  const text = (key: keyof Application, label: string, rows = 3, hint?: string) => (
    <Field label={label} hint={hint}><textarea className="input !h-auto py-2" rows={rows} value={(app[key] as string) ?? ""} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  return (
    <>
      <div className="flex items-start gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0 flex-1">
          <input className="w-full bg-transparent text-[17px] font-semibold outline-none" aria-label="Stellentitel" value={app.job.title} onChange={(e) => set({ job: { ...app.job, title: e.target.value } })} />
          <input className="w-full bg-transparent text-[13px] text-muted outline-none" aria-label="Unternehmen" placeholder="Unternehmen" value={app.job.company} onChange={(e) => set({ job: { ...app.job, company: e.target.value } })} />
        </div>
        <button className="btn btn-icon btn-ghost" aria-label="Schliessen" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="scroll-thin flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap gap-2">
          {jobExists && <button className="btn" onClick={() => { onClose(); open(app.jobId); }}>Stelle ansehen</button>}
          {app.job.url && <a className="btn" href={app.job.url} target="_blank" rel="noopener noreferrer">Originalanzeige <ExternalLink size={13} /></a>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            <select className="input" value={app.status} onChange={(e) => set({ status: e.target.value as AppStatus })}>{APP_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
          </Field>
          <Field label="Bewerbungsdatum"><input type="date" className="input" value={app.appliedAt ?? ""} onChange={(e) => set({ appliedAt: e.target.value || undefined })} /></Field>
          <Field label="Erinnerung am"><input type="date" className="input" value={app.reminderAt ?? ""} onChange={(e) => set({ reminderAt: e.target.value || undefined })} /></Field>
          <Field label="Gehaltsvorstellung"><input className="input" placeholder="z. B. CHF 85'000" value={app.salaryExpectation ?? ""} onChange={(e) => set({ salaryExpectation: e.target.value })} /></Field>
        </div>
        <Field label="Kontaktperson"><input className="input" placeholder="Name, E-Mail, Telefon" value={app.contact ?? ""} onChange={(e) => set({ contact: e.target.value })} /></Field>
        <Field label="Verwendete Dokumente"><input className="input" placeholder="z. B. CV «Business Analyse», Zeugnis 2025" value={app.documents ?? ""} onChange={(e) => set({ documents: e.target.value })} /></Field>
        {text("notes", "Notizen")}
        {text("nextSteps", "Nächste Schritte", 2)}
        {text("interviewNotes", "Interviewnotizen", 4)}
        {text("coverLetter", "Motivationsschreiben", 8, "Entwürfe aus dem Bewerbungsassistenten kannst du hier ablegen und überarbeiten. Die App versendet nichts.")}
        <p className="text-xs text-muted">Erfasst am {fmtDate(app.createdAt)} · zuletzt geändert am {fmtDate(app.updatedAt)}</p>
        <button className="btn btn-danger" onClick={() => { if (confirm("Diese Bewerbung mit allen Notizen löschen?")) { remove(app.id); onClose(); } }}><Trash2 size={14} /> Bewerbung löschen</button>
      </div>
    </>
  );
}

export default function ApplicationsPage() {
  const t = useT();
  const apps = useStore((s) => s.applications), patch = useStore((s) => s.patchApplication), update = useStore((s) => s.update), matches = useStore((s) => s.matches);
  const [openId, setOpenId] = useState<string>();
  const [over, setOver] = useState<AppStatus>();
  const byStatus = useMemo(() => {
    const m = new Map<AppStatus, Application[]>();
    for (const s of APP_STATUSES) m.set(s.id, []);
    for (const a of apps) m.get(a.status)?.push(a);
    return m;
  }, [apps]);
  const current = apps.find((a) => a.id === openId);
  const add = () => {
    const now = new Date().toISOString(), id = uid();
    update("applications", (l) => [{ id, jobId: `manual:${id}`, job: { title: "Neue Bewerbung", company: "", location: "" }, status: "preparing", createdAt: now, updatedAt: now }, ...l]);
    setOpenId(id);
  };
  const drop = (status: AppStatus, id: string) => {
    const a = apps.find((x) => x.id === id);
    if (a && a.status !== status) patch(id, { status, appliedAt: status === "applied" && !a.appliedAt ? new Date().toISOString().slice(0, 10) : a.appliedAt });
  };
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-6 md:px-8">
        <PageHeader title={t("Meine Bewerbungen")} sub="Karten per Drag-and-drop zwischen den Spalten verschieben oder antippen, um Status und Notizen zu bearbeiten. Bewerbungen werden von der App nie automatisch versendet.">
          <button className="btn" onClick={add}><Plus size={14} /> Bewerbung erfassen</button>
        </PageHeader>
      </div>
      {apps.length === 0 ? (
        <Empty title="Noch keine Bewerbungen">Merke eine Stelle oder setze in der Detailansicht einen Bewerbungsstatus – sie erscheint dann hier im Board.</Empty>
      ) : (
        <div className="scroll-thin flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-4 md:px-8">
          {APP_STATUSES.map((s) => {
            const list = byStatus.get(s.id) ?? [];
            return (
              <section
                key={s.id}
                aria-label={s.label}
                onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
                onDragLeave={() => setOver((o) => (o === s.id ? undefined : o))}
                onDrop={(e) => { e.preventDefault(); setOver(undefined); drop(s.id, e.dataTransfer.getData("text/plain")); }}
                className={`flex w-[236px] shrink-0 flex-col rounded-card border transition-colors duration-150 ${over === s.id ? "border-accent bg-accent-soft" : "border-transparent bg-surface-2"}`}
              >
                <h2 className="flex items-center justify-between px-3 py-2 text-xs font-semibold">{s.label}<span className="num font-normal text-muted">{list.length}</span></h2>
                <div className="scroll-thin min-h-16 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                  {list.map((a) => <Card key={a.id} app={a} score={matches[a.jobId]?.score} onOpen={() => setOpenId(a.id)} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}
      <Sheet open={!!current} onClose={() => setOpenId(undefined)} label="Bewerbung bearbeiten">
        {current && <Editor app={current} onClose={() => setOpenId(undefined)} />}
      </Sheet>
    </div>
  );
}
