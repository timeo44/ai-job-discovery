"use client";

import { useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import type { EducationLevel, FactorKey, Preferences, PrefKey, Profile } from "@core/types.ts";
import { DEFAULT_WEIGHTS } from "@core/types.ts";
import { FACTOR_LABELS } from "@core/matching.ts";
import { INDUSTRY_CONCEPTS, SKILL_CONCEPTS } from "@core/taxonomy.ts";
import { CANTONS, findPlace } from "@core/geo.ts";
import { preferencesFromText } from "@core/nlq.ts";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/repo";
import { CONTRACT_OPTS, EDU_OPTS, REMOTE_OPTS, SENIORITY_OPTS } from "./Filters";
import { Field, ImportanceSelect, MultiChips, Section, TagInput, Toggle } from "./ui";

const LEVELS = ["Muttersprache", "C2", "C1", "B2", "B1", "A2", "A1"];
const SIZES = [{ id: "Startup (< 50)", label: "Startup (< 50)" }, { id: "KMU (50–250)", label: "KMU (50–250)" }, { id: "Mittel (250–1000)", label: "Mittel (250–1000)" }, { id: "Gross (> 1000)", label: "Gross (> 1000)" }];
const num = (v: string) => (v === "" ? undefined : Number(v));

function useProfile() {
  const profile = useStore((s) => s.profile), update = useStore((s) => s.update);
  const set = (patch: Partial<Profile>) => update("profile", (p) => ({ ...p, ...patch }));
  return { profile, set };
}

export function LocationFields() {
  const { profile, set } = useProfile();
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const resolve = async () => {
    const known = findPlace(profile.city);
    if (known && !profile.postalCode) { set({ lat: known.lat, lng: known.lng }); return; }
    if (!profile.city && !profile.postalCode) return;
    setBusy(true);
    try {
      // Geokodierung über OpenStreetMap (Nominatim): übertragen werden nur PLZ und Ort.
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ch,li&q=${encodeURIComponent(`${profile.postalCode} ${profile.city}`.trim())}`);
      const hit = (await res.json())[0];
      if (hit) set({ lat: Number(hit.lat), lng: Number(hit.lon) });
      else if (known) set({ lat: known.lat, lng: known.lng });
      else toast("Der Wohnort wurde nicht gefunden – bitte Schreibweise prüfen.");
    } catch { if (known) set({ lat: known.lat, lng: known.lng }); else toast("Ortssuche nicht erreichbar.", "error"); } finally { setBusy(false); }
  };
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3">
      <Field label="PLZ"><input className="input num" inputMode="numeric" value={profile.postalCode} onChange={(e) => set({ postalCode: e.target.value, lat: undefined, lng: undefined })} onBlur={resolve} /></Field>
      <Field label="Wohnort" hint={busy ? "Suche Koordinaten …" : profile.lat !== undefined ? `Verortet (${profile.lat.toFixed(3)}, ${profile.lng!.toFixed(3)}) – Basis für Pendelzeiten` : "Wird für Pendelzeit und Karte verwendet"}>
        <input className="input" value={profile.city} onChange={(e) => set({ city: e.target.value, lat: undefined, lng: undefined })} onBlur={resolve} />
      </Field>
    </div>
  );
}

export function ProfileForm() {
  const { profile: p, set } = useProfile();
  const skillSuggestions = SKILL_CONCEPTS.filter((c) => c.category === "field" || c.category === "method").map((c) => c.label);
  return (
    <div>
      <Section title="Persönliche Angaben" hint="Nur für dich sichtbar. Der Wohnort wird für die Pendelzeit benötigt.">
        <Field label="Name"><input className="input" value={p.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" /></Field>
        <LocationFields />
      </Section>
      <Section title="Aktuelle Situation">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Aktuelle Position"><input className="input" value={p.currentPosition} onChange={(e) => set({ currentPosition: e.target.value })} /></Field>
          <Field label="Aktueller Arbeitgeber"><input className="input" value={p.currentEmployer} onChange={(e) => set({ currentEmployer: e.target.value })} /></Field>
          <Field label="Berufserfahrung (Jahre)" hint="Wird überschrieben, wenn Stationen mit Daten erfasst sind"><input type="number" min={0} step={0.5} className="input num" value={p.experienceYears} onChange={(e) => set({ experienceYears: Number(e.target.value) || 0 })} /></Field>
        </div>
      </Section>
      <Section title="Ausbildung">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Berufsausbildung"><input className="input" value={p.vocationalTraining} onChange={(e) => set({ vocationalTraining: e.target.value })} placeholder="z. B. Kauffrau EFZ" /></Field>
          <Field label="Höchster Bildungsabschluss"><input className="input" value={p.degree} onChange={(e) => set({ degree: e.target.value })} placeholder="z. B. BSc Wirtschaftsinformatik" /></Field>
          <Field label="Stufe des Abschlusses" hint="Wird mit den Ausbildungsanforderungen der Anzeigen verglichen">
            <select className="input" value={p.degreeLevel} onChange={(e) => set({ degreeLevel: e.target.value as EducationLevel })}><option value="none">Keine Angabe</option>{EDU_OPTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
          </Field>
        </div>
        <div>
          <span className="label">Ausbildungsstationen</span>
          <div className="space-y-2">
            {p.education.map((e, i) => (
              <div key={e.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <input className="input" placeholder="Abschluss" value={e.degree} onChange={(ev) => set({ education: p.education.map((x, k) => k === i ? { ...x, degree: ev.target.value } : x) })} />
                <input className="input" placeholder="Institution" value={e.institution} onChange={(ev) => set({ education: p.education.map((x, k) => k === i ? { ...x, institution: ev.target.value } : x) })} />
                <button className="btn btn-icon btn-ghost btn-danger" aria-label="Station entfernen" onClick={() => set({ education: p.education.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
              </div>
            ))}
            <button className="btn" onClick={() => set({ education: [...p.education, { id: uid(), degree: "", institution: "" }] })}><Plus size={14} />Station hinzufügen</button>
          </div>
        </div>
      </Section>
      <Section title="Berufliche Stationen" hint="Titel und Beschreibung fliessen ins Matching ein: Tätigkeiten werden semantisch erkannt.">
        <div className="space-y-3">
          {p.experience.map((e, i) => {
            const patch = (x: Partial<typeof e>) => set({ experience: p.experience.map((y, k) => (k === i ? { ...y, ...x } : y)) });
            const months = (from?: string, to?: string) => { if (!from) return undefined; const [fy, fm] = from.split("-").map(Number); const t = to ? to.split("-").map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1]; return Math.max(1, (t[0] - fy) * 12 + (t[1] - fm) + 1); };
            return (
              <div key={e.id} className="card space-y-2 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className="input" placeholder="Funktion" aria-label="Funktion" value={e.title} onChange={(ev) => patch({ title: ev.target.value })} />
                  <input className="input" placeholder="Arbeitgeber" aria-label="Arbeitgeber" value={e.employer} onChange={(ev) => patch({ employer: ev.target.value })} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <input type="month" aria-label="Von" className="input !w-36 num" value={e.from ?? ""} onChange={(ev) => patch({ from: ev.target.value || undefined, months: months(ev.target.value, e.to) })} />
                  <span>bis</span>
                  <input type="month" aria-label="Bis (leer = heute)" className="input !w-36 num" value={e.to ?? ""} onChange={(ev) => patch({ to: ev.target.value || undefined, months: months(e.from, ev.target.value || undefined) })} />
                  <span>{e.months ? `${Math.floor(e.months / 12)} J. ${e.months % 12} Mt.` : "leer = heute"}</span>
                  <label className="ml-auto flex items-center gap-1.5"><input type="checkbox" className="accent-[var(--accent)]" checked={!!e.leadership} onChange={(ev) => patch({ leadership: ev.target.checked })} />Führungsfunktion</label>
                  <button className="btn btn-icon btn-ghost btn-danger" aria-label="Station entfernen" onClick={() => set({ experience: p.experience.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
                </div>
                <textarea className="input" rows={2} placeholder="Verantwortungsbereiche und Tätigkeiten" aria-label="Beschreibung" value={e.description ?? ""} onChange={(ev) => patch({ description: ev.target.value })} />
              </div>
            );
          })}
          <button className="btn" onClick={() => set({ experience: [...p.experience, { id: uid(), title: "", employer: "" }] })}><Plus size={14} />Station hinzufügen</button>
        </div>
      </Section>
      <Section title="Kompetenzen" hint="Enter oder Komma trennt Einträge.">
        <Field label="Fachkompetenzen"><TagInput value={p.skills} onChange={(skills) => set({ skills })} suggestions={skillSuggestions} /></Field>
        <Field label="Softwarekenntnisse"><TagInput value={p.software} onChange={(software) => set({ software })} placeholder="z. B. SAP, Excel, Jira" /></Field>
        <Field label="Soft Skills"><TagInput value={p.softSkills} onChange={(softSkills) => set({ softSkills })} /></Field>
        <Field label="Branchenkenntnisse"><TagInput value={p.industries} onChange={(industries) => set({ industries })} suggestions={INDUSTRY_CONCEPTS.map((c) => c.label)} /></Field>
        <Field label="Weiterbildungen"><TagInput value={p.trainings} onChange={(trainings) => set({ trainings })} /></Field>
        <Field label="Zertifikate"><TagInput value={p.certificates} onChange={(certificates) => set({ certificates })} /></Field>
        <Field label="Projekte"><TagInput value={p.projects} onChange={(projects) => set({ projects })} /></Field>
      </Section>
      <Section title="Sprachen">
        <div className="space-y-2">
          {p.languages.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_160px_auto] gap-2">
              <input className="input" placeholder="Sprache" aria-label="Sprache" value={l.language} onChange={(e) => set({ languages: p.languages.map((x, k) => k === i ? { ...x, language: e.target.value } : x) })} />
              <select className="input" aria-label="Sprachlevel" value={LEVELS.includes(l.level) ? l.level : ""} onChange={(e) => set({ languages: p.languages.map((x, k) => k === i ? { ...x, level: e.target.value } : x) })}>
                <option value="">{l.level && !LEVELS.includes(l.level) ? l.level : "Level wählen"}</option>{LEVELS.map((x) => <option key={x}>{x}</option>)}
              </select>
              <button className="btn btn-icon btn-ghost btn-danger" aria-label="Sprache entfernen" onClick={() => set({ languages: p.languages.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
            </div>
          ))}
          <button className="btn" onClick={() => set({ languages: [...p.languages, { language: "", level: "" }] })}><Plus size={14} />Sprache hinzufügen</button>
        </div>
      </Section>
      <Section title="Interessen und Ziele">
        <Field label="Berufliche Interessen"><TagInput value={p.interests} onChange={(interests) => set({ interests })} /></Field>
        <Field label="Karriereziele"><textarea className="input" rows={3} value={p.careerGoals} onChange={(e) => set({ careerGoals: e.target.value })} placeholder="Wohin möchtest du dich in den nächsten Jahren entwickeln?" /></Field>
      </Section>
    </div>
  );
}

export type PrefGroup = "free" | "roles" | "location" | "conditions" | "culture";

function Row({ label, k, children, exclusion }: { label: string; k: PrefKey; children: React.ReactNode; exclusion?: boolean }) {
  const prefs = useStore((s) => s.prefs), update = useStore((s) => s.update);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2"><span className="label !mb-0">{label}</span>
        <ImportanceSelect exclusion={exclusion} value={prefs.importance[k]} onChange={(v) => update("prefs", (p) => ({ ...p, importance: { ...p.importance, [k]: v } }))} /></div>
      {children}
    </div>
  );
}

export function FreeTextPrefs() {
  const prefs = useStore((s) => s.prefs), update = useStore((s) => s.update);
  const [text, setText] = useState(prefs.freeText);
  const [understood, setUnderstood] = useState<string[] | undefined>();
  const apply = () => { const r = preferencesFromText(text, prefs); update("prefs", r.prefs); setUnderstood(r.understood); };
  return (
    <div>
      <textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Vorlieben als Freitext"
        placeholder="«Ich suche eine Junior-Stelle im Bereich Digitalisierung, Prozessmanagement oder Business Analysis. Die Stelle sollte maximal 45 Minuten von meinem Wohnort entfernt sein und mindestens CHF 75'000 pro Jahr bezahlen.»" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" onClick={apply} disabled={!text.trim()}><Sparkles size={14} />In Präferenzen übernehmen</button>
        {understood && (understood.length ? understood.map((u) => <span key={u} className="chip chip-on">{u}</span>) : <span className="text-xs text-muted">Es wurden keine strukturierten Kriterien erkannt. Der Text bleibt als Interessenbeschreibung gespeichert.</span>)}
      </div>
    </div>
  );
}

export function PrefsForm({ groups = ["free", "roles", "location", "conditions", "culture"] }: { groups?: PrefGroup[] }) {
  const prefs = useStore((s) => s.prefs), update = useStore((s) => s.update);
  const set = (patch: Partial<Preferences>) => update("prefs", (p) => ({ ...p, ...patch }));
  const has = (g: PrefGroup) => groups.includes(g);
  const titleSuggestions = SKILL_CONCEPTS.filter((c) => c.category === "field").map((c) => c.label);
  return (
    <div>
      {has("free") && (
        <Section title="In eigenen Worten" hint="Beschreibe, was du suchst. Erkannte Kriterien (Stufe, Pendelzeit, Gehalt, Bereiche …) werden in die Felder darunter übernommen.">
          <FreeTextPrefs />
        </Section>
      )}
      {has("roles") && (
        <Section title="Tätigkeit" hint="Jede Präferenz lässt sich einzeln gewichten. «Zwingend» deckelt den Score bei Verletzung auf 45 %.">
          <Row label="Gewünschte Berufsbezeichnungen" k="titles"><TagInput value={prefs.titles} onChange={(titles) => set({ titles })} suggestions={titleSuggestions} placeholder="z. B. Business Analyst" /></Row>
          <Row label="Gewünschte Tätigkeiten" k="activities"><TagInput value={prefs.activities} onChange={(activities) => set({ activities })} suggestions={SKILL_CONCEPTS.filter((c) => c.category === "method").map((c) => c.label)} /></Row>
          <Row label="Erfahrungsstufe" k="seniority"><MultiChips options={SENIORITY_OPTS.slice(0, 4)} value={prefs.seniorities} onChange={(seniorities) => set({ seniorities })} /></Row>
          <Row label="Interessante Branchen" k="industries"><TagInput value={prefs.industries} onChange={(industries) => set({ industries })} suggestions={INDUSTRY_CONCEPTS.map((c) => c.label)} /></Row>
          <Row label="Ausgeschlossene Branchen" k="excludedIndustries" exclusion><TagInput value={prefs.excludedIndustries} onChange={(excludedIndustries) => set({ excludedIndustries })} suggestions={["Glücksspiel", "Tabak", "Rüstung", "Krypto / Blockchain"]} /></Row>
          <Row label="Wunschunternehmen" k="companies"><TagInput value={prefs.companies} onChange={(companies) => set({ companies })} /></Row>
          <Row label="Ausgeschlossene Unternehmen" k="excludedCompanies" exclusion><TagInput value={prefs.excludedCompanies} onChange={(excludedCompanies) => set({ excludedCompanies })} /></Row>
        </Section>
      )}
      {has("location") && (
        <Section title="Ort und Arbeitsweg" hint="Pendelzeiten werden aus der Luftlinie geschätzt (Tür zu Tür). Exakte ÖV-Zeiten kannst du pro Stelle abfragen.">
          <Row label="Maximale Pendelzeit / Pendeldistanz" k="commute">
            <div className="grid grid-cols-2 gap-3">
              <div className="relative"><input type="number" min={0} step={5} className="input num !pr-12" aria-label="Maximale Pendelzeit in Minuten" value={prefs.maxCommuteMinutes ?? ""} onChange={(e) => set({ maxCommuteMinutes: num(e.target.value) })} /><span className="absolute right-2.5 top-1.5 text-xs text-faint">Min.</span></div>
              <div className="relative"><input type="number" min={0} step={5} className="input num !pr-10" aria-label="Maximale Pendeldistanz in Kilometern" value={prefs.maxCommuteKm ?? ""} onChange={(e) => set({ maxCommuteKm: num(e.target.value) })} /><span className="absolute right-2.5 top-1.5 text-xs text-faint">km</span></div>
            </div>
          </Row>
          <Row label="Bevorzugte Arbeitsregionen" k="regions"><TagInput value={prefs.regions} onChange={(regions) => set({ regions })} suggestions={Object.values(CANTONS).slice(0, 26)} placeholder="Ort oder Kanton" /></Row>
          <Row label="Arbeitsmodell (Remote / Hybrid / Vor Ort)" k="workModel"><MultiChips options={REMOTE_OPTS} value={prefs.workModels} onChange={(workModels) => set({ workModels })} /></Row>
          <Row label="Gewünschter Homeoffice-Anteil" k="homeoffice">
            <div className="flex items-center gap-3"><input type="range" min={0} max={100} step={10} className="flex-1 accent-[var(--accent)]" aria-label="Gewünschter Homeoffice-Anteil" value={prefs.homeofficePercent ?? 0} onChange={(e) => set({ homeofficePercent: Number(e.target.value) || undefined })} /><span className="num w-12 text-right text-[13px]">{prefs.homeofficePercent ?? 0} %</span></div>
          </Row>
          <Row label="Bereitschaft zum Umzug" k="relocation"><Toggle checked={prefs.willingToRelocate} onChange={(willingToRelocate) => set({ willingToRelocate })} label="Ich würde für die richtige Stelle umziehen" hint="Stellen ausserhalb der Pendelgrenze werden dann weniger stark abgewertet." /></Row>
        </Section>
      )}
      {has("conditions") && (
        <Section title="Anstellung und Gehalt" hint="Gehaltsangaben in CHF brutto pro Jahr. Stellen ohne Lohnangabe werden beim Gehalt nicht bewertet – weder positiv noch negativ.">
          <Row label="Mindestgehalt / Wunschgehalt" k="salary">
            <div className="grid grid-cols-2 gap-3">
              <div className="relative"><span className="absolute left-2.5 top-1.5 text-xs text-faint">CHF</span><input type="number" min={0} step={1000} className="input num !pl-10" aria-label="Mindestgehalt" placeholder="Minimum" value={prefs.salaryMin ?? ""} onChange={(e) => set({ salaryMin: num(e.target.value) })} /></div>
              <div className="relative"><span className="absolute left-2.5 top-1.5 text-xs text-faint">CHF</span><input type="number" min={0} step={1000} className="input num !pl-10" aria-label="Wunschgehalt" placeholder="Wunsch" value={prefs.salaryTarget ?? ""} onChange={(e) => set({ salaryTarget: num(e.target.value) })} /></div>
            </div>
          </Row>
          <Row label="Arbeitspensum" k="workload">
            <div className="flex items-center gap-2 text-[13px]"><input type="number" min={10} max={100} step={10} className="input num !w-20" aria-label="Pensum von" value={prefs.workloadMin} onChange={(e) => set({ workloadMin: Number(e.target.value) || 10 })} /><span className="text-muted">bis</span><input type="number" min={10} max={100} step={10} className="input num !w-20" aria-label="Pensum bis" value={prefs.workloadMax} onChange={(e) => set({ workloadMax: Number(e.target.value) || 100 })} /><span className="text-muted">%</span></div>
          </Row>
          <Row label="Vertragsart" k="contract"><MultiChips options={CONTRACT_OPTS} value={prefs.contracts} onChange={(contracts) => set({ contracts })} /></Row>
          <Row label="Gewünschtes Eintrittsdatum" k="startDate"><input type="date" className="input !w-44 num" aria-label="Gewünschtes Eintrittsdatum" value={prefs.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value || undefined })} /></Row>
        </Section>
      )}
      {has("culture") && (
        <Section title="Unternehmen und Entwicklung">
          <Row label="Unternehmensgrösse" k="companySize"><MultiChips options={SIZES} value={prefs.companySizes} onChange={(companySizes) => set({ companySizes })} /><p className="mt-1 text-xs text-faint">Die Quellen liefern selten eine Firmengrösse; die Angabe wird gespeichert, fliesst aber nur ein, wo sie bekannt ist.</p></Row>
          <Row label="Weiterbildungsmöglichkeiten" k="training"><Toggle checked={prefs.wantsTraining} onChange={(wantsTraining) => set({ wantsTraining })} label="Weiterbildung soll in der Anzeige erwähnt sein" /></Row>
          <Row label="Entwicklungsmöglichkeiten" k="development"><Toggle checked={prefs.wantsDevelopment} onChange={(wantsDevelopment) => set({ wantsDevelopment })} label="Entwicklungsperspektiven sind mir wichtig" /></Row>
          <Row label="Flexible Arbeitszeiten" k="flexibleHours"><Toggle checked={prefs.wantsFlexibleHours} onChange={(wantsFlexibleHours) => set({ wantsFlexibleHours })} label="Flexible Arbeitszeiten bevorzugt" /></Row>
        </Section>
      )}
    </div>
  );
}

export function WeightsEditor() {
  const weights = useStore((s) => s.weights), update = useStore((s) => s.update);
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  return (
    <Section title="Gewichtung des Matchings" hint="Bestimmt, wie stark jeder Faktor in den Gesamtscore einfliesst. Faktoren ohne Angabe in der Anzeige werden übersprungen.">
      <div className="space-y-2.5">
        {(Object.keys(FACTOR_LABELS) as FactorKey[]).map((k) => (
          <label key={k} className="grid grid-cols-[150px_1fr_44px] items-center gap-3 text-[13px]">
            <span>{FACTOR_LABELS[k]}</span>
            <input type="range" min={0} max={40} value={weights[k]} onChange={(e) => update("weights", { ...weights, [k]: Number(e.target.value) })} className="accent-[var(--accent)]" />
            <span className="num text-right text-muted">{Math.round((weights[k] / total) * 100)} %</span>
          </label>
        ))}
      </div>
      <button className="btn" onClick={() => update("weights", DEFAULT_WEIGHTS)}>Standardgewichtung wiederherstellen</button>
    </Section>
  );
}
