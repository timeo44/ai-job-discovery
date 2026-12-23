"use client";

// Lokaler, regelbasierter Assistent. Antwortet ausschliesslich aus den tatsächlich
// geladenen Stellen und dem hinterlegten Profil – er erfindet nichts und sagt, wenn
// er eine Frage nicht beantworten kann. Mit konfiguriertem KI-Dienst übernimmt dieser.

import type { Job, MatchResult, Profile } from "@core/types.ts";
import { FACTOR_LABELS } from "@core/matching.ts";
import { conceptLabel } from "@core/taxonomy.ts";
import { norm } from "@core/geo.ts";
import type { Scored } from "./jobs";
import type { AssistTask } from "./ai";

export interface AssistantReply { text: string; jobIds: string[] }

const line = (s: Scored, extra = "") => `• [[${s.job.id}]] ${s.job.title} – ${s.job.company}, ${s.job.location} (${s.match.score} %)${extra}`;

export function missingSkillStats(list: Scored[], minScore = 50): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of list) if (s.match.score >= minScore) for (const m of s.match.missingSkills) counts.set(m, (counts.get(m) ?? 0) + 1);
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

export function demandedSkillStats(list: Scored[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of list) for (const c of s.job.skills) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.entries()].map(([id, count]) => ({ label: conceptLabel(id), count })).sort((a, b) => b.count - a.count);
}

export function explainScore(job: Job, m: MatchResult): string {
  const known = m.factors.filter((f) => f.score !== null && f.weight > 0).sort((a, b) => a.score! - b.score!);
  const low = known.filter((f) => f.score! < 70).slice(0, 4).map((f) => `• ${FACTOR_LABELS[f.key]}: ${f.score} % – ${f.note}`);
  const high = known.filter((f) => f.score! >= 85).slice(-3).map((f) => `• ${FACTOR_LABELS[f.key]}: ${f.score} %`);
  return [
    `«${job.title}» bei ${job.company} erreicht ${m.score} %.`,
    m.capped ? `Der Score ist gedeckelt: ${m.capped}.` : "",
    low.length ? `Das drückt den Score:\n${low.join("\n")}` : "Kein einzelner Faktor fällt deutlich ab.",
    high.length ? `Das spricht dafür:\n${high.join("\n")}` : "",
    m.unknown.length ? `Nicht bewertet (keine Angabe in der Anzeige): ${m.unknown.join(" ")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function localAnswer(question: string, list: Scored[], profile: Profile, openJob?: Scored): AssistantReply {
  const q = norm(question);
  if (!list.length) return { text: "Es sind noch keine Stellen geladen. Starte zuerst eine Jobsuche (Schaltfläche «Jetzt suchen»).", jobIds: [] };
  const top = (arr: Scored[], n = 5) => arr.slice(0, n);
  const reply = (text: string, jobs: Scored[] = []): AssistantReply => ({ text, jobIds: jobs.map((j) => j.job.id) });

  const named = list.find((s) => q.includes(norm(s.job.title)) || (q.includes(norm(s.job.company)) && norm(s.job.company).length > 3));
  if (/(warum|wieso|weshalb|why).*(nur|match|score|%)/.test(q) || /erklär.*(score|match)/.test(q)) {
    const target = named ?? openJob;
    if (!target) return reply("Nenne mir die Stelle (Titel oder Firma) oder öffne sie in der Detailansicht – dann erkläre ich den Score Faktor für Faktor.");
    return reply(explainScore(target.job, target.match), [target]);
  }
  if (/(kompetenz|skill|fähigkeit).*(fehl|missing|lücke)|fehl.*(kompetenz|skill)/.test(q)) {
    const stats = missingSkillStats(list).slice(0, 8);
    if (!stats.length) return reply("In den Stellen mit mindestens 50 % Match fehlen dir laut Profil keine der erkannten Kompetenzfelder.");
    return reply(`Diese Kompetenzfelder werden in passenden Stellen (≥ 50 %) verlangt, sind in deinem Profil aber nicht erkennbar:\n${stats.map((s) => `• ${s.label} – in ${s.count} Stellen`).join("\n")}\n\nHinweis: Die Erkennung basiert auf Begriffen in Profil und Anzeige. Wenn du etwas davon kannst, ergänze es im Profil.`);
  }
  if (/weiterbildung|zertifi|kurs|lernen|verbessern/.test(q)) {
    const stats = missingSkillStats(list, 60).slice(0, 5);
    if (!stats.length) return reply("Aus den aktuellen Stellen lässt sich keine klare Lücke ableiten – dein Profil deckt die häufig geforderten Felder ab.");
    const total = list.filter((s) => s.match.score >= 60).length;
    return reply(`Den grössten Hebel hätte «${stats[0].label}»: Es fehlt dir in ${stats[0].count} von ${total} Stellen mit mindestens 60 % Match.\n\nWeitere Lücken:\n${stats.slice(1).map((s) => `• ${s.label} (${s.count} Stellen)`).join("\n")}\n\nWelche konkrete Weiterbildung dazu passt, kann ich ohne KI-Dienst nicht seriös empfehlen.`);
  }
  if (/unternehmen|firmen|arbeitgeber|companies/.test(q)) {
    const by = new Map<string, Scored[]>();
    for (const s of list.filter((x) => x.match.score >= 60)) by.set(s.job.company, [...(by.get(s.job.company) ?? []), s]);
    const rows = [...by.entries()].sort((a, b) => b[1].length - a[1].length || b[1][0].match.score - a[1][0].match.score).slice(0, 8);
    if (!rows.length) return reply("Aktuell gibt es keine Firma mit Stellen ab 60 % Match.");
    return reply(`Firmen mit Stellen ab 60 % Match:\n${rows.map(([c, s]) => `• ${c}: ${s.length} Stelle${s.length > 1 ? "n" : ""}, bester Match ${s[0].match.score} %`).join("\n")}`, rows.map((r) => r[1][0]));
  }
  if (/entwicklung|weiterkommen|karriereschritt|nächster schritt|perspektive/.test(q)) {
    const dev = list.filter((s) => (s.match.factors.find((f) => f.key === "potential")?.score ?? 0) >= 75 && s.match.score >= 55);
    if (!dev.length) return reply("Keine der passenden Anzeigen nennt ausdrücklich Entwicklungs- oder Weiterbildungsmöglichkeiten.");
    return reply(`Diese Stellen nennen Entwicklungsmöglichkeiten und passen zu mindestens 55 %:\n${top(dev, 6).map((s) => line(s)).join("\n")}`, top(dev, 6));
  }
  if (/realistisch|chance|bekommen|ausbildung/.test(q)) {
    const real = list.filter((s) => s.match.realism === "hoch");
    if (!real.length) return reply("Bei keiner Stelle sind Kompetenzen und Erfahrung gleichzeitig gut abgedeckt. Prüfe, ob dein Profil vollständig ist.");
    return reply(`Bei diesen Stellen erfüllst du Kompetenz- und Erfahrungsanforderungen weitgehend (Bewerbungschance: hoch):\n${top(real, 6).map((s) => line(s)).join("\n")}`, top(real, 6));
  }
  if (/remote|homeoffice|home office/.test(q)) {
    const r = list.filter((s) => s.job.remote === "remote" || s.job.remote === "hybrid");
    return r.length ? reply(`Stellen mit Remote- oder Hybrid-Modell:\n${top(r, 6).map((s) => line(s, s.job.remote === "remote" ? " · Remote" : " · Hybrid")).join("\n")}`, top(r, 6)) : reply("Keine der geladenen Stellen nennt Remote- oder Hybrid-Arbeit.");
  }
  if (/nähe|pendel|nah\b|in der nähe/.test(q)) {
    const near = list.filter((s) => s.match.commuteMinutes !== undefined).sort((a, b) => a.match.commuteMinutes! - b.match.commuteMinutes!);
    return near.length ? reply(`Die nächstgelegenen Stellen (geschätzte Pendelzeit):\n${top(near, 6).map((s) => line(s, ` · ca. ${s.match.commuteMinutes} Min.`)).join("\n")}`, top(near, 6)) : reply("Die Pendelzeit kann nicht berechnet werden – bitte hinterlege deinen Wohnort im Profil.");
  }
  if (/(beste|top|passen).*(job|stelle|match)|welche.*jobs|fünf|5 jobs/.test(q) || /best/.test(q)) {
    const n = Number(q.match(/\b(\d{1,2})\b/)?.[1]) || (q.includes("fünf") ? 5 : q.includes("drei") ? 3 : q.includes("zehn") ? 10 : 5);
    return reply(`Deine ${Math.min(n, list.length)} besten Matches:\n${top(list, n).map((s) => line(s)).join("\n")}`, top(list, n));
  }
  if (named) return reply(explainScore(named.job, named.match), [named]);
  return reply(`Das kann ich ohne KI-Dienst nicht beantworten. Der lokale Assistent versteht Fragen zu: besten Matches, Erklärung eines Scores, fehlenden Kompetenzen, Weiterbildung, Firmen, Entwicklungsmöglichkeiten, realistischen Chancen, Remote-Stellen und Stellen in der Nähe.\n\nFür freie Fragen aktiviere den KI-Dienst (Einstellungen → KI).`);
}

/** Vorlagen ohne KI – bauen nur auf Fakten aus Profil und Anzeige auf. */
export function localAssist(task: AssistTask, job: Job, m: MatchResult | undefined, profile: Profile): string {
  const matched = m?.matchedSkills ?? [], missing = m?.missingSkills ?? [];
  switch (task) {
    case "summary":
      return [
        `${job.title} bei ${job.company} (${job.location}).`,
        job.tasks.length ? `Aufgaben laut Anzeige:\n${job.tasks.slice(0, 6).map((t) => `• ${t}`).join("\n")}` : "Die Anzeige enthält keine klar abgegrenzte Aufgabenliste.",
        job.requirements.length ? `Anforderungen laut Anzeige:\n${job.requirements.slice(0, 6).map((t) => `• ${t}`).join("\n")}` : "Die Anzeige enthält keine klar abgegrenzte Anforderungsliste.",
      ].join("\n\n");
    case "analysis":
      return m ? explainScore(job, m) : "Keine Bewertung vorhanden.";
    case "cv-tips":
      return [
        matched.length ? `Stelle diese Punkte im Lebenslauf nach vorne – sie werden in der Anzeige verlangt und sind in deinem Profil belegt:\n${matched.map((s) => `• ${s}`).join("\n")}` : "Zwischen Anzeige und Profil wurden keine direkt übereinstimmenden Kompetenzfelder erkannt.",
        missing.length ? `Diese Felder verlangt die Anzeige, dein Profil belegt sie nicht. Erwähne sie nur, wenn du tatsächlich Erfahrung hast:\n${missing.map((s) => `• ${s}`).join("\n")}` : "",
      ].filter(Boolean).join("\n\n");
    case "interview": {
      const qs = [
        `Was reizt Sie an der Position «${job.title}» bei ${job.company}?`,
        ...job.tasks.slice(0, 3).map((t) => `Erzählen Sie von einer Situation, in der Sie Folgendes getan haben: ${t}`),
        ...missing.slice(0, 2).map((s) => `Sie haben bisher wenig Erfahrung mit ${s}. Wie würden Sie sich einarbeiten?`),
        profile.experience[0] ? `Was haben Sie als ${profile.experience[0].title} erreicht, das für diese Stelle relevant ist?` : "Welche Ihrer bisherigen Erfahrungen ist für diese Stelle am relevantesten?",
        "Welche Gehaltsvorstellung und welchen Eintrittstermin haben Sie?",
      ];
      return `Wahrscheinliche Fragen (aus Anzeige und Profil abgeleitet):\n${qs.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nAntwortvorschläge erstellt der KI-Dienst – ohne ihn bereite die Antworten bitte selbst mit konkreten Beispielen vor.`;
    }
    case "cover-letter": {
      const exp = profile.experience[0];
      return [
        `Bewerbung als ${job.title}`,
        "Sehr geehrte Damen und Herren",
        `Mit grossem Interesse habe ich Ihre Ausschreibung «${job.title}» gelesen.${exp ? ` Als ${exp.title}${exp.employer ? ` bei ${exp.employer}` : ""} bringe ich Erfahrung mit, die zu den beschriebenen Aufgaben passt.` : ""}`,
        matched.length ? `Insbesondere in den Bereichen ${matched.slice(0, 4).join(", ")} kann ich auf meine bisherige Tätigkeit aufbauen.` : "[Hier konkret beschreiben, welche deiner Erfahrungen zu den Aufgaben passen.]",
        profile.degree ? `Meine Ausbildung (${profile.degree}) bildet dafür die fachliche Grundlage.` : "",
        "[Ein konkretes Beispiel aus deiner Praxis ergänzen: Ausgangslage, dein Beitrag, Ergebnis.]",
        "Gerne überzeuge ich Sie in einem persönlichen Gespräch.",
        `Freundliche Grüsse\n${profile.name || "[Name]"}`,
      ].filter(Boolean).join("\n\n");
    }
    case "company":
      return `Zu ${job.company} liegen der App nur die Angaben aus der Stellenanzeige vor${job.industry ? ` (erkannte Branche: ${conceptLabel(job.industry)})` : ""}. Eine Unternehmensanalyse erfordert den KI-Dienst – ohne ihn werden keine Firmeninformationen erfunden.`;
    case "salary":
      return job.salaryMin
        ? `Die Anzeige nennt ${job.salaryCurrency ?? "CHF"} ${job.salaryMin.toLocaleString("de-CH")}${job.salaryMax ? `–${job.salaryMax.toLocaleString("de-CH")}` : ""}${job.salaryPeriod === "month" ? " pro Monat" : " pro Jahr"}.`
        : "Die Anzeige nennt kein Gehalt. Die App schätzt keine Löhne. Offizielle Vergleichswerte liefert der Lohnrechner «Salarium» des Bundesamts für Statistik (www.salarium.bfs.admin.ch).";
  }
}
