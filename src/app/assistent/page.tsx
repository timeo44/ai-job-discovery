"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { useScoredJobs, type Scored } from "@/lib/jobs";
import { aiStatus, chat, jobSummary } from "@/lib/ai";
import { localAnswer } from "@/lib/assistant";
import { MethodNote, PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

interface Msg { role: "user" | "assistant"; content: string; method?: "ki" | "regeln" }

const EXAMPLES = [
  "Welche Jobs passen am besten zu mir?",
  "Welche Kompetenzen fehlen mir?",
  "Welche Weiterbildung würde meine Chancen verbessern?",
  "Welche Stellen sind realistisch erreichbar?",
  "Zeige mir Stellen mit hohem Entwicklungspotenzial.",
  "Welche Unternehmen suchen aktuell Profile wie meines?",
];

/** Stellenverweise der Form [[jobId]] werden zu Schaltflächen – nur für Stellen, die wirklich geladen sind. */
function Rich({ text, byId }: { text: string; byId: Map<string, Scored> }) {
  const open = useStore((s) => s.open);
  return (
    <>
      {text.split(/(\[\[[^\]]+\]\])/).map((part, i) => {
        const id = part.match(/^\[\[([^\]]+)\]\]$/)?.[1];
        if (!id) return <Fragment key={i}>{part}</Fragment>;
        const s = byId.get(id);
        if (!s) return null;
        return <button key={i} className="num rounded border border-border bg-surface px-1 text-[11px] hover:border-border-strong cursor-pointer" title={`${s.job.title} öffnen`} onClick={() => open(id)}>{s.match.score} % ↗</button>;
      })}
    </>
  );
}

export default function AssistantPage() {
  const t = useT();
  const list = useScoredJobs(), profile = useStore((s) => s.profile), consent = useStore((s) => s.settings.aiConsent);
  const openJobId = useStore((s) => s.selectedJobId);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<{ available: boolean; model?: string }>();
  const end = useRef<HTMLDivElement>(null);
  const byId = new Map(list.map((s) => [s.job.id, s]));

  useEffect(() => { void aiStatus().then(setAi); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, busy]);

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: q }];
    setMessages(next); setInput(""); setBusy(true);
    let answer: Msg | undefined;
    try {
      // Der KI-Dienst erhält nur tatsächlich gefundene Stellen (die 40 besten) – er darf keine erfinden.
      const res = await chat(next.map(({ role, content }) => ({ role, content })), list.filter((s) => !s.job.isSample).slice(0, 40).map((s) => jobSummary(s.job, s.match)));
      if (res) answer = { role: "assistant", content: res, method: "ki" };
    } catch (e) {
      useStore.getState().toast(`KI-Dienst nicht erreichbar (${(e as Error).message}) – regelbasierte Antwort.`);
    }
    if (!answer) answer = { role: "assistant", content: localAnswer(q, list, profile, openJobId ? byId.get(openJobId) : undefined).text, method: "regeln" };
    setMessages([...next, answer]); setBusy(false);
  };

  return (
    <div className="mx-auto flex h-full max-w-[760px] flex-col px-4 pt-6 md:px-8">
      <PageHeader title={t("KI-Assistent")} sub={<>Antworten beziehen sich ausschliesslich auf die {list.length} tatsächlich geladenen Stellen und dein Profil.{" "}
        {ai?.available && consent ? <>KI-Dienst aktiv{ai.model ? ` (${ai.model})` : ""}.</> : ai?.available ? <>Ein KI-Dienst ist eingerichtet, aber du hast der Übermittlung deiner Profildaten noch nicht zugestimmt (<Link className="underline" href="/einstellungen/">Einstellungen</Link>). Bis dahin antwortet die regelbasierte Auswertung.</> : <>Kein KI-Dienst eingerichtet – es antwortet die regelbasierte Auswertung deiner Matches.</>}</>} />
      <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto pb-4">
        {messages.length === 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {EXAMPLES.map((e) => <button key={e} className="rounded-ctl border border-border bg-surface px-3 py-2.5 text-left text-[13px] transition-colors duration-150 hover:border-border-strong cursor-pointer" onClick={() => send(e)}>{e}</button>)}
          </div>
        )}
        {messages.map((m, i) => m.role === "user" ? (
          <div key={i} className="ml-auto w-fit max-w-[85%] rounded-card bg-surface-2 px-3.5 py-2 text-[14px]">{m.content}</div>
        ) : (
          <div key={i} className="max-w-[92%]">
            <div className="whitespace-pre-wrap text-[14px] leading-relaxed"><Rich text={m.content} byId={byId} /></div>
            {m.method && <div className="mt-2"><MethodNote method={m.method} /></div>}
          </div>
        ))}
        {busy && <div className="space-y-2" aria-busy="true" aria-label="Antwort wird erstellt"><div className="skeleton h-3 w-2/3" /><div className="skeleton h-3 w-1/2" /></div>}
        <div ref={end} />
      </div>
      <form className="mb-4 flex items-end gap-2 rounded-card border border-border bg-surface p-2 focus-within:border-border-strong" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <textarea
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] outline-none placeholder:text-faint"
          rows={1} value={input} placeholder="Frage zu deinen Matches, z. B. «Warum hat die Stelle bei Scandit nur 72 %?»" aria-label="Nachricht"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
        />
        <button className="btn btn-primary btn-icon" aria-label="Senden" disabled={busy || !input.trim()}><ArrowUp size={16} /></button>
      </form>
    </div>
  );
}
