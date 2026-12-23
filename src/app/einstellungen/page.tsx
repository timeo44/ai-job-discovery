"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, LogOut, RotateCcw, Trash2 } from "lucide-react";
import { ADAPTERS } from "@core/sources.ts";
import { useStore } from "@/lib/store";
import { EMPTY_USER_DATA, supabase, type Settings, type SliceKey } from "@/lib/repo";
import { download, fmtDate } from "@/lib/jobs";
import { aiStatus } from "@/lib/ai";
import { PageHeader, Section, TagInput, Toggle, Field } from "@/components/ui";
import { useT } from "@/lib/i18n";

const KIND_LABEL = { "public-api": "Öffentliche API", "company-feed": "Karriereseiten-Feed", "keyed-api": "API mit Schlüssel (Backend)", "link-only": "Nur Link" } as const;
const TOKEN_SOURCES = [
  { id: "greenhouse", label: "Greenhouse-Boards", hint: "Kennung aus boards.greenhouse.io/<kennung>" },
  { id: "lever", label: "Lever-Konten", hint: "Kennung aus jobs.lever.co/<kennung>" },
  { id: "smartrecruiters", label: "SmartRecruiters-Firmen", hint: "Kennung aus careers.smartrecruiters.com/<Kennung>" },
  { id: "personio", label: "Personio-Konten (nur Backend)", hint: "Subdomain aus <konto>.jobs.personio.de" },
] as const;

export default function SettingsPage() {
  const t = useT();
  const settings = useStore((s) => s.settings), update = useStore((s) => s.update), repo = useStore((s) => s.repo), toast = useStore((s) => s.toast);
  const email = useStore((s) => s.userEmail), runSearch = useStore((s) => s.runSearch), searching = useStore((s) => s.searching);
  const agents = useStore((s) => s.agents), prefs = useStore((s) => s.prefs), profile = useStore((s) => s.profile), docs = useStore((s) => s.documents);
  const [ai, setAi] = useState<{ available: boolean; model?: string }>();
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Settings>) => update("settings", (s) => ({ ...s, ...patch }));
  const setSources = (patch: Partial<Settings["sources"]>) => set({ sources: { ...settings.sources, ...patch } });
  const local = repo?.mode === "local";

  useEffect(() => { void aiStatus(true).then(setAi); }, []);

  const push = async (on: boolean) => {
    if (!on) return set({ pushNotifications: false });
    if (typeof Notification === "undefined") return toast("Dieser Browser unterstützt keine Benachrichtigungen.");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("Benachrichtigungen wurden im Browser nicht erlaubt.");
    set({ pushNotifications: true });
  };

  const exportData = () => {
    const st = useStore.getState();
    const data: Record<string, unknown> = { exportedAt: new Date().toISOString(), account: st.userEmail ?? "lokal" };
    for (const k of Object.keys(EMPTY_USER_DATA) as SliceKey[]) data[k] = st[k];
    download(`job-discovery-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
  };

  const deleteDocs = async () => {
    if (!confirm(`Alle ${docs.length} Dokumente und Lebenslauf-Versionen endgültig löschen? Das Profil bleibt erhalten.`)) return;
    setBusy(true);
    try {
      for (const d of docs) if (d.storagePath) await repo?.deleteFile(d.storagePath);
      update("documents", []); update("cvs", []);
      toast("Alle Dokumente gelöscht", "success");
    } catch (e) { toast(`Löschen fehlgeschlagen: ${(e as Error).message}`, "error"); } finally { setBusy(false); }
  };

  const deleteAccount = async () => {
    if (!confirm("Konto mit Profil, Dokumenten, Bewerbungen und allen weiteren Daten endgültig löschen? Das kann nicht rückgängig gemacht werden.")) return;
    setBusy(true);
    try {
      await repo?.deleteEverything();
      if (supabase) await supabase.auth.signOut(); else location.href = location.pathname.replace(/einstellungen\/?$/, "");
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const query = prefs.titles[0] ?? profile.currentPosition ?? "";
  const fetchable = ADAPTERS.filter((a) => a.fetchJobs), linkOnly = ADAPTERS.filter((a) => !a.fetchJobs);
  const result = (id: string) => settings.sourceResults.find((r) => r.id === id);

  return (
    <div className="mx-auto max-w-[900px] px-4 py-6 md:px-8">
      <PageHeader title={t("Einstellungen")} sub={email ? `Angemeldet als ${email}` : "Lokaler Entwicklungsmodus ohne Konto"} />

      <Section title="Sprache und Darstellung" hint="Navigation und zentrale Bedienelemente sind übersetzt; Fliesstexte und Erklärungen sind derzeit nur auf Deutsch verfügbar.">
        <div className="grid max-w-md grid-cols-2 gap-3">
          <Field label="Sprache">
            <select className="input" value={settings.language} onChange={(e) => set({ language: e.target.value as Settings["language"] })}>
              <option value="de">Deutsch</option><option value="en">English</option><option value="fr">Français</option><option value="it">Italiano</option>
            </select>
          </Field>
          <Field label="Farbschema">
            <select className="input" value={settings.theme} onChange={(e) => set({ theme: e.target.value as Settings["theme"] })}>
              <option value="system">Wie System</option><option value="light">Hell</option><option value="dark">Dunkel</option>
            </select>
          </Field>
        </div>
        <p className="text-xs text-muted">Formate: Datum TT.MM.JJJJ · Währung CHF · Gehalt brutto pro Jahr · Entfernungen in km.</p>
      </Section>

      <Section title="Automatische Jobsuche" hint={local ? "Im lokalen Modus läuft die Suche, solange die App geöffnet ist." : "Der Hintergrunddienst (GitHub Actions) aktualisiert den Stellenbestand nach Zeitplan; zusätzlich prüft die App beim Öffnen, ob eine Suche fällig ist."}>
        <div className="flex max-w-md items-end gap-3">
          <Field label="Suchfrequenz" className="flex-1">
            <select className="input" value={settings.frequency} onChange={(e) => set({ frequency: e.target.value as Settings["frequency"] })}>
              <option value="6h">Alle 6 Stunden</option><option value="daily">Täglich</option><option value="weekly">Wöchentlich</option><option value="manual">Nur manuell</option>
            </select>
          </Field>
          <button className="btn" disabled={searching} onClick={() => runSearch()}>{searching ? t("Suche läuft …") : t("Jetzt suchen")}</button>
        </div>
        <p className="text-xs text-muted">Letzte Suche: {settings.lastSearchAt ? `${fmtDate(settings.lastSearchAt)}, ${new Date(settings.lastSearchAt).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })} Uhr` : "noch nie"}</p>
        {agents.length > 0 && (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface text-[13px]">
            {agents.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1"><span className="block truncate">{a.name}</span><span className="block text-xs text-muted">Gespeicherte Suche seit {fmtDate(a.createdAt)}</span></span>
                <button className="btn btn-ghost !h-7 !text-xs" onClick={() => update("agents", (l) => l.filter((x) => x.id !== a.id))}>Entfernen</button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Benachrichtigungen" hint="Neue Treffer erscheinen immer im Benachrichtigungscenter (Glocke). Push und E-Mail sind optional.">
        <div className="divide-y divide-border">
          <Toggle checked={settings.rules.minScore90} onChange={(v) => set({ rules: { ...settings.rules, minScore90: v } })} label="Neue Stelle mit mindestens 90 % Match" />
          <Toggle checked={settings.rules.wishCompanies} onChange={(v) => set({ rules: { ...settings.rules, wishCompanies: v } })} label="Neue Stelle bei einem Wunschunternehmen" />
          <Toggle checked={settings.rules.nearby} onChange={(v) => set({ rules: { ...settings.rules, nearby: v } })} label="Neue Stelle in der Nähe" hint="Innerhalb deiner maximalen Pendelzeit bzw. Distanz" />
          <Toggle checked={settings.rules.salaryFit} onChange={(v) => set({ rules: { ...settings.rules, salaryFit: v } })} label="Neue Stelle mit passendem, veröffentlichtem Gehalt" />
          <Toggle checked={settings.rules.deadlines} onChange={(v) => set({ rules: { ...settings.rules, deadlines: v } })} label="Bewerbungsfrist einer gespeicherten Stelle läuft bald ab" />
          <Toggle checked={settings.pushNotifications} onChange={push} label="Browser-Benachrichtigungen" hint="Werden angezeigt, solange die App in einem Tab geöffnet ist." />
          <Toggle checked={settings.emailNotifications} onChange={(v) => set({ emailNotifications: v })} label="E-Mail-Benachrichtigungen" hint={local ? "Nur mit Backend verfügbar." : "Versand durch den Hintergrunddienst, sofern dort ein E-Mail-Dienst (RESEND_API_KEY) eingerichtet ist. Ohne diesen Schlüssel wird nichts versendet."} />
        </div>
      </Section>

      <Section title="Jobquellen" hint="Abgefragt werden nur offizielle APIs und öffentliche Feeds. Plattformen ohne solche Schnittstelle werden nicht ausgelesen – die App öffnet dort eine vorbereitete Suche.">
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {fetchable.map((a) => {
            const r = result(a.id), on = settings.sources.enabled[a.id] !== false;
            return (
              <li key={a.id} className="px-3 py-1">
                <Toggle checked={on} onChange={(v) => setSources({ enabled: { ...settings.sources.enabled, [a.id]: v } })} label={`${a.name} · ${KIND_LABEL[a.kind]}`}
                  hint={`${a.note}${r ? ` — Letzter Lauf: ${r.status === "ok" ? `${r.count} Stellen` : r.status === "error" ? `Fehler (${r.message})` : `übersprungen (${r.message})`}` : ""}`} />
              </li>
            );
          })}
        </ul>
        {TOKEN_SOURCES.map((s) => (
          <Field key={s.id} label={s.label} hint={s.hint}>
            <TagInput value={settings.sources[s.id]} onChange={(v) => setSources({ [s.id]: v.map((x) => x.trim().toLowerCase()).filter(Boolean) })} placeholder="Kennung eingeben, Enter drücken" />
          </Field>
        ))}
        <Field label="Suchbegriffe für Adzuna und Jooble" hint="Leer = aus deinen gesuchten Jobtiteln abgeleitet. Beide Dienste benötigen einen API-Schlüssel im Backend.">
          <TagInput value={settings.sources.keywords} onChange={(v) => setSources({ keywords: v })} placeholder="z. B. Business Analyst" />
        </Field>
        <div className="divide-y divide-border">
          <Toggle checked={settings.sources.includeRemoteAbroad} onChange={(v) => setSources({ includeRemoteAbroad: v })} label="Remote-Stellen ausserhalb der Schweiz behalten" />
          <Toggle checked={settings.showSamples} onChange={(v) => set({ showSamples: v })} label="Beispieldaten einblenden" hint="Acht frei erfundene Stellen zum Ausprobieren. Sie sind überall als «Beispiel» markiert, haben keinen Bewerbungslink und fliessen nicht in die Statistik ein." />
        </div>
        <div>
          <h3 className="label">Plattformen ohne öffentliche Schnittstelle</h3>
          <p className="mb-2 text-xs text-muted">Öffnet die Suche{query ? ` nach «${query}»` : ""} direkt auf der Plattform. Es werden keine Profildaten übertragen, nur der Suchbegriff und der Ort in der Adresse.</p>
          <div className="flex flex-wrap gap-1.5">
            {linkOnly.map((a) => <a key={a.id} className="chip hover:!text-text" title={a.note} href={a.searchUrl?.(query, profile.city ?? "") ?? a.homepage} target="_blank" rel="noopener noreferrer">{a.name} <ExternalLink size={11} /></a>)}
          </div>
        </div>
      </Section>

      <Section title="KI-Dienst" hint="Der API-Schlüssel liegt ausschliesslich im Backend (Supabase Edge Function). Ohne KI arbeiten Analyse, Matching und Assistent regelbasiert und weisen das aus.">
        <p className="text-[13px]">{ai === undefined ? "Status wird geprüft …" : ai.available ? `Verfügbar${ai.model ? ` · Modell ${ai.model}` : ""}` : local ? "Nicht verfügbar: im lokalen Modus gibt es kein Backend." : "Nicht verfügbar: Die Edge Function «ai» ist nicht bereitgestellt oder es ist kein API-Schlüssel hinterlegt."}</p>
        <Toggle checked={settings.aiEnabled} onChange={(v) => set({ aiEnabled: v })} label="KI-Dienst verwenden" hint="Standardmässig an. Lebenslauf-Analyse, Bewerbungsassistent und Karriere-Chat senden dafür Lebenslauf- und Profilinhalte an den KI-Dienst. Ausgeschaltet verlassen diese Inhalte dein Konto nicht und alles läuft regelbasiert. Es gelten Nutzungslimits pro Stunde und Tag." />
      </Section>

      <Section title="Daten und Konto" hint="Deine Daten sind nur für dein Konto lesbar (Row Level Security). An Jobplattformen werden keine persönlichen Daten übermittelt.">
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => { if (confirm("Onboarding neu starten? Profil, Dokumente und Bewerbungen bleiben erhalten; du gehst die Schritte nur noch einmal durch.")) set({ onboarded: false }); }}><RotateCcw size={14} /> Onboarding neu starten</button>
          <button className="btn" onClick={exportData}><Download size={14} /> Alle Daten exportieren (JSON)</button>
          {supabase && <button className="btn" onClick={() => supabase?.auth.signOut()}><LogOut size={14} /> {t("Abmelden")}</button>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-danger" disabled={busy || !docs.length} onClick={deleteDocs}><Trash2 size={14} /> Alle Dokumente löschen</button>
          <button className="btn btn-danger" disabled={busy} onClick={deleteAccount}><Trash2 size={14} /> {local ? "Alle lokalen Daten löschen" : "Konto und alle Daten löschen"}</button>
        </div>
      </Section>
    </div>
  );
}
