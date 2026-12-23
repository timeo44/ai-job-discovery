"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { useStore } from "@/lib/store";
import { CvReview, Dropzone, type Pending } from "@/components/Documents";
import { LocationFields, PrefsForm, ProfileForm } from "@/components/ProfileForms";
import { Field } from "@/components/ui";

const STEPS = ["Anmeldung", "Lebenslauf", "Analyse", "Profil prüfen", "Präferenzen", "Standort", "Gehalt & Modell", "Matching starten"];

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [pending, setPending] = useState<Pending | undefined>();
  const email = useStore((s) => s.userEmail), mode = useStore((s) => s.repo?.mode), profile = useStore((s) => s.profile), prefs = useStore((s) => s.prefs);
  const update = useStore((s) => s.update), runSearch = useStore((s) => s.runSearch), searching = useStore((s) => s.searching);
  const [starting, setStarting] = useState(false);
  const next = () => setStep((s) => Math.min(7, s + 1));
  const finish = async () => {
    setStarting(true);
    update("settings", (s) => ({ ...s, onboarded: true }));
    await runSearch();
    router.replace("/");
  };
  return (
    <div className="mx-auto min-h-dvh max-w-[820px] px-5 py-8 md:py-12">
      <ol className="flex gap-1.5" aria-label="Fortschritt">
        {STEPS.map((s, i) => <li key={s} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? "bg-text" : "bg-border"}`} aria-current={i === step ? "step" : undefined} title={s} />)}
      </ol>
      <p className="mt-4 eyebrow">Schritt <span className="num">{step + 1}</span> von 8 · {STEPS[step]}</p>

      {step === 1 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">Womit sollen wir dein Profil aufbauen?</h1>
          <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted"><Check size={14} className="text-score-top" />{mode === "local" ? "Lokaler Entwicklungsmodus – keine Anmeldung nötig." : `Angemeldet als ${email}.`}</p>
          <div className="mt-8"><Dropzone onPending={(p) => { setPending(p); setStep(3); }} /></div>
          <button className="btn mt-6" onClick={() => setStep(3)}>Ohne Lebenslauf: Profil manuell erfassen</button>
        </div>
      )}
      {step === 3 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">{pending ? "Stimmt, was wir gelesen haben?" : "Dein Profil"}</h1>
          <p className="mt-2 text-[13px] text-muted">{pending ? "Korrigiere, ergänze oder lösche Einträge. Erst mit «Ins Profil übernehmen» wird etwas gespeichert." : "Die wichtigsten Angaben fürs Matching sind Kompetenzen, Stationen, Abschluss und Sprachen. Alles lässt sich später ändern."}</p>
          <div className="mt-6">{pending ? <CvReview pending={pending} onDone={() => setPending(undefined)} /> : <ProfileForm />}</div>
          {!pending && <div className="mt-6 flex justify-between"><button className="btn" onClick={() => setStep(1)}>Zurück</button><button className="btn btn-primary btn-lg" onClick={next}>Weiter</button></div>}
        </div>
      )}
      {step === 4 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">Was für eine Stelle suchst du?</h1>
          <PrefsForm groups={["free", "roles"]} />
          <div className="mt-6 flex justify-between"><button className="btn" onClick={() => setStep(3)}>Zurück</button><button className="btn btn-primary btn-lg" onClick={next}>Weiter</button></div>
        </div>
      )}
      {step === 5 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">Wo wohnst du, und wie weit willst du pendeln?</h1>
          <div className="mt-6 max-w-md space-y-4">
            <LocationFields />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Maximale Pendelzeit (Min.)"><input type="number" min={0} step={5} className="input num" value={prefs.maxCommuteMinutes ?? ""} onChange={(e) => update("prefs", { ...prefs, maxCommuteMinutes: e.target.value === "" ? undefined : Number(e.target.value) })} /></Field>
              <Field label="Maximale Distanz (km)"><input type="number" min={0} step={5} className="input num" value={prefs.maxCommuteKm ?? ""} onChange={(e) => update("prefs", { ...prefs, maxCommuteKm: e.target.value === "" ? undefined : Number(e.target.value) })} /></Field>
            </div>
            {!profile.city && <p className="text-xs text-muted">Ohne Wohnort können weder Pendelzeiten noch der Suchradius berechnet werden.</p>}
          </div>
          <div className="mt-8 flex justify-between"><button className="btn" onClick={() => setStep(4)}>Zurück</button><button className="btn btn-primary btn-lg" onClick={next}>Weiter</button></div>
        </div>
      )}
      {step === 6 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">Gehalt und Arbeitsmodell</h1>
          <PrefsForm groups={["conditions"]} />
          <div className="mt-6 flex justify-between"><button className="btn" onClick={() => setStep(5)}>Zurück</button><button className="btn btn-primary btn-lg" onClick={next}>Weiter</button></div>
        </div>
      )}
      {step === 7 && (
        <div className="anim-rise">
          <h1 className="mt-2 text-[28px] font-semibold leading-tight">Bereit für dein persönliches Matching</h1>
          <dl className="mt-6 grid max-w-lg grid-cols-[150px_1fr] gap-y-2 text-[13px]">
            <dt className="text-muted">Profil</dt><dd>{profile.name || "ohne Namen"} · {profile.skills.length + profile.software.length} Kompetenzen · {profile.experience.length} Stationen</dd>
            <dt className="text-muted">Gesucht</dt><dd>{[...prefs.titles, ...prefs.activities].slice(0, 5).join(", ") || "keine Angabe"}</dd>
            <dt className="text-muted">Wohnort</dt><dd>{[profile.postalCode, profile.city].filter(Boolean).join(" ") || "keine Angabe"}{prefs.maxCommuteMinutes ? ` · bis ${prefs.maxCommuteMinutes} Min.` : ""}</dd>
            <dt className="text-muted">Gehalt</dt><dd>{prefs.salaryMin ? `ab CHF ${prefs.salaryMin.toLocaleString("de-CH")}` : "keine Angabe"} · {prefs.workloadMin}–{prefs.workloadMax} %</dd>
          </dl>
          <p className="mt-6 max-w-lg text-[13px] text-muted">Beim Start werden die aktivierten Quellen abgefragt und jede Stelle gegen dein Profil bewertet. Je nach Quelle dauert das einige Sekunden.</p>
          <div className="mt-8 flex justify-between"><button className="btn" onClick={() => setStep(6)} disabled={starting}>Zurück</button><button className="btn btn-accent btn-lg" onClick={finish} disabled={starting}>{starting || searching ? "Suche und bewerte Stellen …" : "Persönliches Job-Matching starten"}</button></div>
        </div>
      )}
    </div>
  );
}
