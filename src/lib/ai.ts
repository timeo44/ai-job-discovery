"use client";

// Zugriff auf den KI-Dienst (Supabase Edge Function `ai`). Der API-Schlüssel liegt
// ausschliesslich serverseitig. Ist kein Dienst erreichbar oder hat der Nutzer die KI abgeschaltet
// des Nutzers, arbeiten alle Funktionen mit der lokalen, regelbasierten Rückfallebene –
// das UI weist jeweils aus, welche Methode verwendet wurde.

import type { Job, MatchResult, Preferences, Profile } from "@core/types.ts";
import { parseCv, type ParsedCv } from "@core/cvparse.ts";
import { supabase } from "./repo";
import { useStore } from "./store";

let status: { available: boolean; model?: string; checkedAt: number } | undefined;

export async function aiStatus(force = false): Promise<{ available: boolean; model?: string }> {
  if (!supabase) return { available: false };
  if (status && !force && Date.now() - status.checkedAt < 5 * 60e3) return status;
  try {
    const { data, error } = await supabase.functions.invoke("ai", { body: { action: "status" } });
    status = { available: !error && !!data?.available, model: data?.model, checkedAt: Date.now() };
  } catch { status = { available: false, checkedAt: Date.now() }; }
  return status;
}

/** Die KI ist standardmässig an; in den Einstellungen lässt sie sich abschalten. */
export async function aiUsable(): Promise<boolean> {
  if (!useStore.getState().settings.aiEnabled) return false;
  return (await aiStatus()).available;
}

async function call<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.functions.invoke("ai", { body: { action, ...payload } });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return data.result as T;
}

export function profileSummary(p: Profile, prefs: Preferences) {
  return {
    position: p.currentPosition, employer: p.currentEmployer, years: p.experienceYears, degree: p.degree, degreeLevel: p.degreeLevel,
    experience: p.experience.map((e) => ({ title: e.title, employer: e.employer, from: e.from, to: e.to, description: e.description })),
    education: p.education, trainings: p.trainings, certificates: p.certificates, skills: p.skills, software: p.software,
    languages: p.languages, industries: p.industries, softSkills: p.softSkills, interests: p.interests, careerGoals: p.careerGoals,
    projects: p.projects, city: p.city,
    preferences: { titles: prefs.titles, activities: prefs.activities, salaryMin: prefs.salaryMin, workload: [prefs.workloadMin, prefs.workloadMax], maxCommuteMinutes: prefs.maxCommuteMinutes, freeText: prefs.freeText },
  };
}

export function jobSummary(j: Job, m?: MatchResult) {
  return {
    id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, seniority: j.seniority, contract: j.contract,
    workload: j.workloadMin ? [j.workloadMin, j.workloadMax] : null, salary: j.salaryMin ? [j.salaryMin, j.salaryMax, j.salaryCurrency, j.salaryPeriod] : null,
    score: m?.score, commuteMinutes: m?.commuteMinutes, missing: m?.missingSkills,
  };
}

export async function extractCv(text: string): Promise<ParsedCv> {
  if (await aiUsable()) {
    try { return { ...(await call<ParsedCv>("cv-extract", { text: text.slice(0, 60000) })), method: "ki" }; }
    catch (e) { useStore.getState().toast(`KI-Analyse nicht verfügbar (${(e as Error).message}) – lokale Analyse verwendet.`); }
  }
  return parseCv(text);
}

export type AssistTask = "cover-letter" | "cv-tips" | "interview" | "summary" | "company" | "salary" | "analysis";

export async function assist(task: AssistTask, job: Job, match: MatchResult | undefined, cvText: string): Promise<{ text: string; method: "ki" } | null> {
  if (!(await aiUsable())) return null;
  const { profile, prefs } = useStore.getState();
  const text = await call<string>("assist", {
    task, profile: profileSummary(profile, prefs), cv: cvText.slice(0, 30000),
    job: { ...jobSummary(job, match), description: job.description.slice(0, 12000) },
    match: match ? { score: match.score, factors: match.factors, reasons: match.reasons, weaknesses: match.weaknesses } : undefined,
  });
  return { text, method: "ki" };
}

export async function chat(messages: { role: "user" | "assistant"; content: string }[], jobs: ReturnType<typeof jobSummary>[]): Promise<string | null> {
  if (!(await aiUsable())) return null;
  const { profile, prefs } = useStore.getState();
  return call<string>("chat", { messages: messages.slice(-12), profile: profileSummary(profile, prefs), jobs });
}
