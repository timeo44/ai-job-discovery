"use client";

import { useRef, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { applyParsedCv, type ParsedCv } from "@core/cvparse.ts";
import { useStore } from "@/lib/store";
import { uid, type CvVersion, type DocKind, type DocMeta } from "@/lib/repo";
import { ACCEPT, extractText } from "@/lib/docs";
import { extractCv } from "@/lib/ai";
import { Field, MethodNote, TagInput } from "./ui";

export const DOC_KINDS: { id: DocKind; label: string }[] = [
  { id: "cv", label: "Lebenslauf" }, { id: "reference", label: "Arbeitszeugnis" }, { id: "diploma", label: "Diplom" },
  { id: "certificate", label: "Zertifikat" }, { id: "letter", label: "Motivationsschreiben" }, { id: "other", label: "Sonstiges" },
];

export interface Pending { doc: DocMeta; parsed: ParsedCv }

/** Drag-and-drop-Upload. Liest den Text im Browser aus, speichert die Datei geschützt und analysiert sie. */
export function Dropzone({ onPending, defaultKind = "cv" }: { onPending: (p: Pending) => void; defaultKind?: DocKind }) {
  const repo = useStore((s) => s.repo), update = useStore((s) => s.update), toast = useStore((s) => s.toast);
  const [kind, setKind] = useState<DocKind>(defaultKind);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);

  const handle = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      try {
        setBusy(`Lese ${file.name} …`);
        const text = await extractText(file);
        const id = uid();
        let storagePath: string | undefined;
        try { storagePath = await repo?.uploadFile(id, file); } catch (e) { toast(`Datei konnte nicht im Speicher abgelegt werden: ${(e as Error).message}`, "error"); }
        const doc: DocMeta = { id, kind, fileName: file.name, mime: file.type, size: file.size, storagePath, text, createdAt: new Date().toISOString() };
        update("documents", (d) => [doc, ...d]);
        if (kind === "letter" || kind === "other") { toast(`${file.name} gespeichert`, "success"); continue; }
        setBusy(`Analysiere ${file.name} …`);
        onPending({ doc, parsed: await extractCv(text) });
      } catch (e) {
        toast(`${file.name}: ${(e as Error).message}`, "error");
      }
    }
    setBusy(undefined);
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">Dokumenttyp:</span>
        {DOC_KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)} className={`chip cursor-pointer !h-7 ${kind === k.id ? "chip-on" : "hover:!text-text"}`}>{k.label}</button>)}
      </div>
      <div role="button" tabIndex={0} aria-label="Dateien hochladen"
        onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") input.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void handle(e.dataTransfer.files); }}
        className={`grid cursor-pointer place-items-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors duration-150 ${over ? "border-accent bg-accent-soft" : "border-border-strong hover:bg-surface-2/50"}`}>
        {busy ? <div className="w-full max-w-xs space-y-2"><p className="text-[13px]">{busy}</p><div className="skeleton h-1.5 w-full" /></div> : (
          <div>
            <Upload size={20} className="mx-auto text-muted" />
            <p className="mt-2 text-sm font-medium">Dateien hierher ziehen oder klicken</p>
            <p className="mt-1 text-xs text-muted">PDF, DOCX oder TXT · bis 10 MB · der Text wird in deinem Browser ausgelesen</p>
          </div>
        )}
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files) void handle(e.target.files); e.target.value = ""; }} />
      </div>
      <p className="mt-2 text-xs text-faint">{repo?.mode === "supabase" ? "Die Originaldatei wird in deinem privaten, zugriffsgeschützten Speicher abgelegt." : "Lokaler Modus: Es wird nur der ausgelesene Text in diesem Browser gespeichert, nicht die Originaldatei."}</p>
    </div>
  );
}

/** Prüfansicht: alle erkannten Angaben sind editierbar, bevor sie ins Profil gelangen. */
export function CvReview({ pending, onDone }: { pending: Pending; onDone: () => void }) {
  const update = useStore((s) => s.update), toast = useStore((s) => s.toast), cvs = useStore((s) => s.cvs);
  const [cv, setCv] = useState<ParsedCv>(pending.parsed);
  const isCv = pending.doc.kind === "cv";
  const [name, setName] = useState(`Lebenslauf ${cvs.length + 1}`), [focus, setFocus] = useState("");
  const set = (patch: Partial<ParsedCv>) => setCv((c) => ({ ...c, ...patch }));
  const langTags = cv.languages.map((l) => (l.level ? `${l.language} (${l.level})` : l.language));
  const apply = () => {
    update("profile", (p) => applyParsedCv(p, isCv ? cv : { ...cv, name: undefined, experience: [], education: [], languages: [], currentPosition: undefined, currentEmployer: undefined, degree: undefined, degreeLevel: undefined, experienceYears: undefined }));
    if (isCv) {
      const version: CvVersion = { id: uid(), name: name || "Lebenslauf", focus, documentId: pending.doc.id, text: pending.doc.text, parsed: cv, createdAt: new Date().toISOString(), active: cvs.length === 0 };
      update("cvs", (list) => [version, ...list]);
    }
    toast("Angaben ins Profil übernommen", "success");
    onDone();
  };
  const empty = !cv.experience.length && !cv.skills.length && !cv.software.length && !cv.languages.length && !cv.certificates.length;
  return (
    <div className="card anim-rise">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div><h3 className="text-sm font-semibold">Erkannte Angaben prüfen</h3><p className="text-xs text-muted">{pending.doc.fileName} · Nichts wird übernommen, bevor du bestätigst.</p></div>
        <MethodNote method={cv.method} />
      </div>
      <div className="space-y-4 p-4">
        {empty && <p className="rounded-ctl bg-surface-2 px-3 py-2 text-[13px] text-muted">Aus diesem Dokument konnte wenig Strukturiertes gelesen werden. Du kannst die Felder von Hand ergänzen oder das Profil manuell pflegen.</p>}
        {isCv && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name dieser Lebenslauf-Version"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Berufliche Ausrichtung (optional)"><input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="z. B. Business Analysis" /></Field>
              <Field label="Name"><input className="input" value={cv.name ?? ""} onChange={(e) => set({ name: e.target.value })} /></Field>
              <div className="grid grid-cols-[90px_1fr] gap-2"><Field label="PLZ"><input className="input num" value={cv.postalCode ?? ""} onChange={(e) => set({ postalCode: e.target.value })} /></Field><Field label="Wohnort"><input className="input" value={cv.city ?? ""} onChange={(e) => set({ city: e.target.value })} /></Field></div>
              <Field label="Aktuelle Position"><input className="input" value={cv.currentPosition ?? ""} onChange={(e) => set({ currentPosition: e.target.value })} /></Field>
              <Field label="Aktueller Arbeitgeber"><input className="input" value={cv.currentEmployer ?? ""} onChange={(e) => set({ currentEmployer: e.target.value })} /></Field>
              <Field label="Höchster Abschluss"><input className="input" value={cv.degree ?? ""} onChange={(e) => set({ degree: e.target.value })} /></Field>
              <Field label="Berufserfahrung (Jahre)" hint="Summe der erkannten Beschäftigungsdauern"><input type="number" step={0.5} className="input num" value={cv.experienceYears ?? ""} onChange={(e) => set({ experienceYears: e.target.value === "" ? undefined : Number(e.target.value) })} /></Field>
            </div>
            <div>
              <span className="label">Berufserfahrung <span className="num text-faint">({cv.experience.length})</span>{cv.leadership && <span className="ml-2 chip">Führungserfahrung erkannt</span>}</span>
              <div className="space-y-2">
                {cv.experience.map((e, i) => (
                  <div key={e.id} className="grid gap-2 rounded-ctl border border-border p-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input className="input" aria-label="Funktion" value={e.title} onChange={(ev) => set({ experience: cv.experience.map((x, k) => k === i ? { ...x, title: ev.target.value } : x) })} />
                    <input className="input" aria-label="Arbeitgeber" value={e.employer} onChange={(ev) => set({ experience: cv.experience.map((x, k) => k === i ? { ...x, employer: ev.target.value } : x) })} />
                    <div className="flex items-center gap-2 text-xs text-muted"><span className="num whitespace-nowrap">{e.from ?? "?"} – {e.to ?? "heute"}{e.months ? ` · ${e.months} Mt.` : ""}</span>
                      <button className="btn btn-icon btn-ghost btn-danger" aria-label="Eintrag löschen" onClick={() => set({ experience: cv.experience.filter((_, k) => k !== i) })}><Trash2 size={14} /></button></div>
                    {e.description && <textarea className="input sm:col-span-3" rows={2} aria-label="Verantwortungsbereiche" value={e.description} onChange={(ev) => set({ experience: cv.experience.map((x, k) => k === i ? { ...x, description: ev.target.value } : x) })} />}
                  </div>
                ))}
                {!cv.experience.length && <p className="text-xs text-muted">Keine Stationen erkannt.</p>}
              </div>
            </div>
            <div>
              <span className="label">Ausbildungsstationen <span className="num text-faint">({cv.education.length})</span></span>
              <div className="space-y-2">
                {cv.education.map((e, i) => (
                  <div key={e.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                    <input className="input" aria-label="Abschluss" value={e.degree} onChange={(ev) => set({ education: cv.education.map((x, k) => k === i ? { ...x, degree: ev.target.value } : x) })} />
                    <input className="input" aria-label="Institution" value={e.institution} onChange={(ev) => set({ education: cv.education.map((x, k) => k === i ? { ...x, institution: ev.target.value } : x) })} />
                    <button className="btn btn-icon btn-ghost btn-danger" aria-label="Eintrag löschen" onClick={() => set({ education: cv.education.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            </div>
            <Field label="Sprachkenntnisse" hint="Format: Sprache (Level)"><TagInput value={langTags} onChange={(tags) => set({ languages: tags.map((t) => { const m = t.match(/^(.*?)\s*\((.*)\)$/); return m ? { language: m[1], level: m[2] } : { language: t, level: "" }; }) })} /></Field>
          </>
        )}
        <Field label="Kompetenzen"><TagInput value={cv.skills} onChange={(skills) => set({ skills })} /></Field>
        <Field label="Technologien und Software"><TagInput value={cv.software} onChange={(software) => set({ software })} /></Field>
        <Field label="Zertifikate"><TagInput value={cv.certificates} onChange={(certificates) => set({ certificates })} /></Field>
        <Field label="Weiterbildungen"><TagInput value={cv.trainings} onChange={(trainings) => set({ trainings })} /></Field>
        <Field label="Branchenkenntnisse"><TagInput value={cv.industries} onChange={(industries) => set({ industries })} /></Field>
        <Field label="Projekte"><TagInput value={cv.projects} onChange={(projects) => set({ projects })} /></Field>
        <Field label="Relevante Schlüsselbegriffe"><TagInput value={cv.keywords} onChange={(keywords) => set({ keywords })} /></Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
        <button className="btn" onClick={onDone}>Verwerfen</button>
        <button className="btn btn-primary" onClick={apply}>Ins Profil übernehmen</button>
      </div>
    </div>
  );
}
