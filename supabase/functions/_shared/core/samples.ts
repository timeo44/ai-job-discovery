// BEISPIELDATEN – frei erfundene Stellen fiktiver Firmen, ausschliesslich für
// Entwicklung und Offline-Tests. Sie sind im UI deutlich als «Beispiel» markiert,
// haben keinen Originallink und werden nur geladen, wenn der Nutzer sie in den
// Einstellungen aktiviert. Gehälter stehen nur dort, wo das Beispiel sie «ausschreibt».

import type { Job, RawJob } from "./types.ts";
import { normalizeJob } from "./normalize.ts";

const s = (n: number, title: string, company: string, location: string, daysAgo: number, body: string, extra: Partial<RawJob> = {}): RawJob => ({
  sourceId: "sample", sourceName: "Beispieldaten", externalId: `sample-${n}`, url: "", title, company, location, country: "CH",
  descriptionText: body, isSample: true, publishedAt: new Date(Date.now() - daysAgo * 864e5).toISOString(), ...extra,
});

const RAW: RawJob[] = [
  s(1, "Junior Business Analyst 80–100 %", "Beispiel Versicherung AG", "Zürich", 1,
    `Die Beispiel Versicherung AG ist eine fiktive Versicherung für Testzwecke.\n\n## Deine Aufgaben\n• Anforderungen der Fachbereiche aufnehmen und als User Stories dokumentieren\n• Geschäftsprozesse analysieren und mit BPMN modellieren\n• Digitalisierungsprojekte im agilen Team begleiten\n• Auswertungen und Reporting mit SQL und Power BI erstellen\n\n## Dein Profil\n• Bachelor in Wirtschaftsinformatik, Betriebsökonomie oder vergleichbar\n• Erste Berufserfahrung in Business Analysis oder Prozessmanagement\n• Sehr gute Deutschkenntnisse und gute Englischkenntnisse\n• Kenntnisse in Jira und Confluence von Vorteil\n\n## Wir bieten\n• Hybrides Arbeiten mit bis zu 60 % Homeoffice\n• Budget für Weiterbildung, z. B. IREB CPRE\n• Jahresgehalt CHF 78'000 – 88'000`, { salaryMin: 78000, salaryMax: 88000, salaryCurrency: "CHF", remote: "hybrid" }),
  s(2, "Prozessmanager/in Digitalisierung", "Muster Kantonalbank (Beispiel)", "Winterthur", 3,
    `Fiktive Bank für Testzwecke.\n\n## Ihre Aufgaben\n• Prozessoptimierung und Automatisierung von Abläufen im Kreditgeschäft\n• Leitung von Teilprojekten in der digitalen Transformation\n• Moderation von Workshops mit Stakeholdern\n\n## Ihr Profil\n• Abschluss FH oder Universität\n• Mindestens 3 Jahre Berufserfahrung im Prozessmanagement, idealerweise im Banking\n• Erfahrung mit Lean Six Sigma und RPA (UiPath)\n• Verhandlungssicheres Deutsch\n\n## Wir bieten\n• Flexible Arbeitszeiten und Entwicklungsmöglichkeiten`, { remote: "hybrid" }),
  s(3, "Trainee Projektmanagement", "Beispiel Bahnen AG", "Bern", 0,
    `Fiktives Transportunternehmen im öffentlichen Verkehr.\n\n## Aufgaben\n• Mitarbeit in Projekten der Digitalisierung\n• Projektkoordination, Reporting und Stakeholder-Kommunikation\n\n## Anforderungen\n• Hochschulabschluss (Bachelor oder Master), Berufseinsteiger willkommen\n• Analytisches Denken, strukturierte Arbeitsweise\n• Deutsch fliessend, Französisch von Vorteil\n\n## Das bieten wir\n• 18-monatiges Trainee-Programm mit Mentoring und Weiterbildung`, { contract: "trainee" }),
  s(4, "Senior Data Engineer", "Testwerk Software GmbH (Beispiel)", "Zug", 6,
    `Fiktives Softwareunternehmen (SaaS).\n\n## What you'll do\n• Build data pipelines with Python, Spark and dbt on AWS\n• Own our data warehouse (Snowflake)\n\n## Requirements\n• At least 6 years of experience in data engineering\n• Master degree in computer science\n• Fluent English\n\n## Benefits\n• Remote-first, CHF 130'000 – 150'000`, { salaryMin: 130000, salaryMax: 150000, salaryCurrency: "CHF", remote: "remote" }),
  s(5, "Sachbearbeiter/in Administration 60 %", "Beispiel Treuhand AG", "St. Gallen", 9,
    `Fiktives Treuhandbüro.\n\n## Aufgaben\n• Allgemeine Administration und Kundenbetreuung\n• Buchhaltung mit Abacus\n\n## Profil\n• Kaufmännische Ausbildung (EFZ)\n• Gute MS-Office-Kenntnisse, insbesondere Excel\n• Deutsch als Muttersprache`),
  s(6, "IT Consultant ERP (Junior)", "Demo Consulting AG (Beispiel)", "Basel", 2,
    `Fiktive IT-Beratung.\n\n## Deine Aufgaben\n• Einführung von ERP-Systemen (SAP S/4HANA) bei KMU\n• Anforderungsanalyse und Prozessmodellierung\n• Schulung der Anwender\n\n## Das bringst du mit\n• Bachelor Wirtschaftsinformatik oder Betriebswirtschaft\n• Interesse an Geschäftsprozessen und Digitalisierung\n• Deutsch und Englisch fliessend\n\n## Wir bieten\n• Strukturierte Weiterbildung und klare Karriereperspektiven\n• Hybrid, Reisetätigkeit ca. 30 %`, { remote: "hybrid" }),
  s(7, "Product Owner Kundenportal", "Beispiel Krankenkasse", "Luzern", 12,
    `Fiktive Krankenversicherung.\n\n## Aufgaben\n• Verantwortung für Backlog und Roadmap des Kundenportals\n• Enge Zusammenarbeit mit UX und Entwicklung (Scrum)\n\n## Anforderungen\n• Mindestens 4 Jahre Erfahrung als Product Owner oder Business Analyst\n• Zertifizierung als Product Owner oder Scrum Master\n• Deutsch verhandlungssicher\n\n## Angebot\n• 80–100 %, Homeoffice möglich`, { remote: "hybrid" }),
  s(8, "Praktikum Data Analytics (6 Monate)", "Muster Detailhandel AG (Beispiel)", "Zürich", 4,
    `Fiktives Detailhandelsunternehmen.\n\n## Aufgaben\n• Datenanalyse und Dashboards mit Power BI\n• Unterstützung im Controlling\n\n## Profil\n• Laufendes oder abgeschlossenes Studium\n• Gute Kenntnisse in Excel und SQL, Python von Vorteil\n• Deutsch und Englisch\n\n## Wir bieten\n• Praktikumslohn CHF 2'500 pro Monat`, { contract: "internship" }),
];

export function sampleJobs(now = new Date().toISOString()): Job[] {
  return RAW.map((r) => normalizeJob(r, now));
}
