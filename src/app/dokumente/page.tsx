"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { fmtDate } from "@/lib/jobs";
import { extractCv } from "@/lib/ai";
import { CvReview, DOC_KINDS, Dropzone, type Pending } from "@/components/Documents";
import { Empty, PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function DocumentsPage() {
  const t = useT();
  const docs = useStore((s) => s.documents), cvs = useStore((s) => s.cvs), update = useStore((s) => s.update), repo = useStore((s) => s.repo), toast = useStore((s) => s.toast);
  const [queue, setQueue] = useState<Pending[]>([]);
  const remove = async (id: string) => {
    const d = docs.find((x) => x.id === id);
    if (!d || !window.confirm(`«${d.fileName}» endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return;
    if (d.storagePath) await repo?.deleteFile(d.storagePath);
    update("documents", docs.filter((x) => x.id !== id));
    update("cvs", cvs.filter((c) => c.documentId !== id));
    toast("Dokument gelöscht", "success");
  };
  const openFile = async (path: string) => { const url = await repo?.fileUrl(path); if (url) window.open(url, "_blank", "noopener"); else toast("Datei konnte nicht geöffnet werden.", "error"); };
  return (
    <div className="mx-auto max-w-[940px] px-4 py-6 md:px-8">
      <PageHeader title={t("Dokumente")} sub="Lebensläufe, Arbeitszeugnisse, Diplome, Zertifikate und Motivationsschreiben. Die Analyse schlägt Profildaten vor – du prüfst sie, bevor etwas übernommen wird." />
      <Dropzone onPending={(p) => setQueue((q) => [...q, p])} />
      {queue.length > 0 && <div className="mt-6 space-y-4">{queue.map((p) => <CvReview key={p.doc.id} pending={p} onDone={() => setQueue((q) => q.filter((x) => x.doc.id !== p.doc.id))} />)}</div>}

      <h2 className="mt-10 text-sm font-semibold">Lebenslauf-Versionen</h2>
      <p className="mt-1 text-[13px] text-muted">Mehrere Versionen für unterschiedliche Ausrichtungen. Die aktive Version ist im Bewerbungsassistenten vorausgewählt.</p>
      {cvs.length === 0 ? <p className="mt-3 text-[13px] text-muted">Noch keine Version – lade oben einen Lebenslauf hoch.</p> : (
        <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
          {cvs.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="activeCv" className="accent-[var(--accent)]" checked={c.active} onChange={() => update("cvs", cvs.map((x) => ({ ...x, active: x.id === c.id })))} aria-label={`${c.name} als aktive Version`} /></label>
              <input className="input !w-48" aria-label="Name der Version" value={c.name} onChange={(e) => update("cvs", cvs.map((x) => x.id === c.id ? { ...x, name: e.target.value } : x))} />
              <input className="input min-w-32 flex-1" aria-label="Ausrichtung" placeholder="Ausrichtung" value={c.focus} onChange={(e) => update("cvs", cvs.map((x) => x.id === c.id ? { ...x, focus: e.target.value } : x))} />
              <span className="text-xs text-muted">{fmtDate(c.createdAt)} · {c.parsed.experience.length} Stationen · {c.parsed.skills.length + c.parsed.software.length} Kompetenzen</span>
              <button className="btn btn-icon btn-ghost btn-danger" aria-label={`Version ${c.name} löschen`} onClick={() => update("cvs", cvs.filter((x) => x.id !== c.id))}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-sm font-semibold">Alle Dokumente <span className="num font-normal text-muted">{docs.length}</span></h2>
      {docs.length === 0 ? <Empty title="Noch keine Dokumente">Hochgeladene Dateien erscheinen hier.</Empty> : (
        <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{d.fileName}</span><span className="block text-xs text-muted">{fmtDate(d.createdAt)} · {(d.size / 1024).toFixed(0)} KB · {d.text.length.toLocaleString("de-CH")} Zeichen Text</span></span>
              <select className="input !w-auto" aria-label="Dokumenttyp" value={d.kind} onChange={(e) => update("documents", docs.map((x) => x.id === d.id ? { ...x, kind: e.target.value as typeof d.kind } : x))}>{DOC_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
              <button className="btn" onClick={async () => { const parsed = await extractCv(d.text); setQueue((q) => [...q.filter((x) => x.doc.id !== d.id), { doc: d, parsed }]); }}>Erneut analysieren</button>
              {d.storagePath && <button className="btn btn-icon btn-ghost" aria-label="Originaldatei öffnen" title="Originaldatei öffnen" onClick={() => openFile(d.storagePath!)}><Download size={14} /></button>}
              <button className="btn btn-icon btn-ghost btn-danger" aria-label={`${d.fileName} löschen`} onClick={() => remove(d.id)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
