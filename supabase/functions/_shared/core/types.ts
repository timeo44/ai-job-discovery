// Gemeinsames Datenmodell – wird vom Frontend (Next.js) und von den
// Supabase Edge Functions (Deno) verwendet. Keine Laufzeit-Abhängigkeiten.

export type RemoteType = "onsite" | "hybrid" | "remote" | "unknown";
export type ContractType = "permanent" | "temporary" | "internship" | "trainee" | "freelance" | "unknown";
export type Seniority = "entry" | "junior" | "mid" | "senior" | "lead" | "unknown";
export type JobStatus = "active" | "expired" | "removed";

export interface JobSourceRef {
  sourceId: string;
  sourceName: string;
  externalId: string;
  url: string;
  publishedAt?: string;
  lastSeenAt: string;
}

/** Rohdaten, wie sie ein Quellen-Adapter liefert (vor Normalisierung). */
export interface RawJob {
  sourceId: string;
  sourceName: string;
  externalId: string;
  url: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  country?: string;
  descriptionHtml?: string;
  descriptionText?: string;
  remote?: RemoteType;
  contract?: ContractType;
  salaryText?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  publishedAt?: string;
  expiresAt?: string;
  tags?: string[];
  department?: string;
  isSample?: boolean;
}

export interface Job {
  id: string;
  fingerprint: string;
  contentHash: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  city?: string;
  canton?: string;
  country?: string;
  lat?: number;
  lng?: number;
  remote: RemoteType;
  workloadMin?: number;
  workloadMax?: number;
  contract: ContractType;
  seniority: Seniority;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: "year" | "month" | "hour";
  description: string;
  requirements: string[];
  tasks: string[];
  benefits: string[];
  languages: string[];
  education?: string;
  industry?: string;
  department?: string;
  skills: string[]; // Konzept-IDs aus der Taxonomie
  minYears?: number;
  publishedAt?: string;
  expiresAt?: string;
  firstSeenAt: string;
  lastCheckedAt: string;
  updatedAt?: string;
  status: JobStatus;
  sources: JobSourceRef[];
  isSample: boolean;
}

export type Importance = "required" | "very" | "important" | "optional" | "unimportant" | "exclusion";

export interface LanguageSkill { language: string; level: string }
export interface ExperienceEntry {
  id: string; title: string; employer: string; from?: string; to?: string;
  months?: number; description?: string; leadership?: boolean;
}
export interface EducationEntry { id: string; degree: string; institution: string; from?: string; to?: string }

export interface Profile {
  name: string;
  email?: string;
  city: string;
  postalCode: string;
  lat?: number;
  lng?: number;
  vocationalTraining: string;
  degree: string;
  degreeLevel: EducationLevel;
  currentPosition: string;
  currentEmployer: string;
  experienceYears: number;
  experience: ExperienceEntry[];
  education: EducationEntry[];
  trainings: string[];
  certificates: string[];
  skills: string[];
  software: string[];
  languages: LanguageSkill[];
  industries: string[];
  softSkills: string[];
  interests: string[];
  careerGoals: string;
  projects: string[];
  keywords: string[];
}

export type EducationLevel = "none" | "apprenticeship" | "hf" | "bachelor" | "master" | "phd";

export type PrefKey =
  | "titles" | "activities" | "industries" | "excludedIndustries" | "companies" | "excludedCompanies"
  | "salary" | "workload" | "commute" | "homeoffice" | "regions" | "workModel" | "contract"
  | "startDate" | "seniority" | "companySize" | "training" | "development" | "flexibleHours" | "relocation";

export interface Preferences {
  titles: string[];
  activities: string[];
  industries: string[];
  excludedIndustries: string[];
  companies: string[];
  excludedCompanies: string[];
  salaryMin?: number;
  salaryTarget?: number;
  workloadMin: number;
  workloadMax: number;
  maxCommuteMinutes?: number;
  maxCommuteKm?: number;
  homeofficePercent?: number;
  regions: string[];
  workModels: RemoteType[];
  contracts: ContractType[];
  startDate?: string;
  seniorities: Seniority[];
  companySizes: string[];
  wantsTraining: boolean;
  wantsDevelopment: boolean;
  wantsFlexibleHours: boolean;
  willingToRelocate: boolean;
  freeText: string;
  importance: Record<PrefKey, Importance>;
}

export type FactorKey =
  | "skills" | "experience" | "education" | "languages" | "salary" | "location"
  | "workload" | "remote" | "industry" | "interests" | "potential";

export type MatchWeights = Record<FactorKey, number>;

export interface FactorResult {
  key: FactorKey;
  /** 0–100, oder null wenn die Stellenanzeige dazu keine Information enthält. */
  score: number | null;
  weight: number;
  note: string;
}

export interface RequirementCheck { text: string; status: "met" | "partial" | "missing" | "unknown" }

export interface MatchResult {
  jobId: string;
  score: number;
  factors: FactorResult[];
  reasons: string[];
  weaknesses: string[];
  unknown: string[];
  matchedSkills: string[];
  missingSkills: string[];
  requirementChecks: RequirementCheck[];
  excluded?: string;
  capped?: string;
  distanceKm?: number;
  commuteMinutes?: number;
  realism: "hoch" | "mittel" | "gering";
}

export interface LearnedPreferences {
  /** Konzept-ID → Gewicht (-1…1), aus Speichern/Ausblenden abgeleitet. */
  concepts: Record<string, number>;
  companies: Record<string, number>;
  remote: Record<string, number>;
  enabled: boolean;
}

export interface JobFilters {
  query: string;
  title: string;
  company: string;
  industry: string;
  location: string;
  radiusKm?: number;
  maxCommuteMinutes?: number;
  salaryMin?: number;
  workloadMin?: number;
  workloadMax?: number;
  remote: RemoteType[];
  contracts: ContractType[];
  seniorities: Seniority[];
  publishedWithinDays?: number;
  sources: string[];
  minScore?: number;
  languages: string[];
  education?: EducationLevel;
  concepts: string[];
  /** Stichwörter aus der Sprachsuche; jedes muss in Titel, Firma oder Inseratetext vorkommen. */
  terms?: string[];
  /** Die Suchwörter, aus denen `concepts` erkannt wurde – ein Treffer im Inserat genügt ebenfalls. */
  conceptWords?: string[];
  /** true = Stellen mit Abweichungen bei Gehalt, Pensum oder Distanz ausblenden statt kennzeichnen. */
  strict?: boolean;
  excludeTerms?: string[];
  excludeRemote?: RemoteType[];
  excludeContracts?: ContractType[];
  excludeSeniorities?: Seniority[];
  excludeLanguages?: string[];
}

export const EMPTY_FILTERS: JobFilters = {
  query: "", title: "", company: "", industry: "", location: "",
  remote: [], contracts: [], seniorities: [], sources: [], languages: [], concepts: [],
};

export const DEFAULT_WEIGHTS: MatchWeights = {
  skills: 25, experience: 12, education: 8, languages: 8, salary: 8, location: 12,
  workload: 5, remote: 5, industry: 5, interests: 8, potential: 4,
};

export const EMPTY_PROFILE: Profile = {
  name: "", city: "", postalCode: "", vocationalTraining: "", degree: "", degreeLevel: "none",
  currentPosition: "", currentEmployer: "", experienceYears: 0, experience: [], education: [],
  trainings: [], certificates: [], skills: [], software: [], languages: [], industries: [],
  softSkills: [], interests: [], careerGoals: "", projects: [], keywords: [],
};

export const DEFAULT_PREFERENCES: Preferences = {
  titles: [], activities: [], industries: [], excludedIndustries: [], companies: [], excludedCompanies: [],
  workloadMin: 80, workloadMax: 100, regions: [], workModels: [], contracts: [], seniorities: [],
  companySizes: [], wantsTraining: false, wantsDevelopment: false, wantsFlexibleHours: false,
  willingToRelocate: false, freeText: "",
  importance: {
    titles: "very", activities: "important", industries: "optional", excludedIndustries: "exclusion",
    companies: "optional", excludedCompanies: "exclusion", salary: "important", workload: "important",
    commute: "very", homeoffice: "optional", regions: "optional", workModel: "optional",
    contract: "important", startDate: "unimportant", seniority: "very", companySize: "unimportant",
    training: "optional", development: "optional", flexibleHours: "optional", relocation: "unimportant",
  },
};

export const EMPTY_LEARNED: LearnedPreferences = { concepts: {}, companies: {}, remote: {}, enabled: true };
