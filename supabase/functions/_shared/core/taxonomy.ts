// Kompetenz-Taxonomie für das semantische Matching ohne LLM.
// Jedes Konzept hat Aliasse (DE/EN) und verwandte Konzepte. Zwei Texte gelten als
// ähnlich, wenn sie dieselben oder verwandte Konzepte enthalten – unabhängig von der
// genauen Berufsbezeichnung.

export type ConceptCategory = "field" | "method" | "tool" | "tech" | "soft" | "industry";

export interface Concept {
  id: string;
  label: string;
  category: ConceptCategory;
  aliases: string[];
  related?: string[];
}

const c = (id: string, label: string, category: ConceptCategory, aliases: string[], related: string[] = []): Concept =>
  ({ id, label, category, aliases, related });

export const CONCEPTS: Concept[] = [
  // Tätigkeitsfelder
  c("business-analysis", "Business Analysis", "field", ["business analysis", "business analyst", "business analyse", "geschäftsanalyse", "business-analyst", "fachanalyse"], ["requirements", "process-mgmt", "digitalization", "data-analysis", "consulting"]),
  c("requirements", "Requirements Engineering", "method", ["requirements engineering", "requirements engineer", "anforderungsmanagement", "anforderungsanalyse", "anforderungen aufnehmen", "user stories", "ireb", "cpre", "lastenheft", "pflichtenheft"], ["business-analysis", "product-mgmt", "agile"]),
  c("process-mgmt", "Prozessmanagement", "field", ["prozessmanagement", "process management", "prozessmanager", "process manager", "prozessoptimierung", "process optimization", "process improvement", "prozessanalyse", "geschäftsprozesse", "business process", "bpmn", "prozessmodellierung", "prozessverantwort", "operational excellence"], ["business-analysis", "lean", "digitalization", "quality", "automation"]),
  c("digitalization", "Digitalisierung", "field", ["digitalisierung", "digitalization", "digitalisation", "digitale transformation", "digital transformation", "digital business", "digitalisierungsprojekt"], ["process-mgmt", "business-analysis", "automation", "project-mgmt", "it-consulting"]),
  c("project-mgmt", "Projektmanagement", "field", ["projektmanagement", "project management", "projektleiter", "projektleitung", "project manager", "projektmanager", "pmo", "projektkoordination", "project coordinator", "teilprojektleit", "ipma", "pmp", "prince2", "hermes"], ["agile", "product-mgmt", "digitalization", "stakeholder"]),
  c("product-mgmt", "Produktmanagement", "field", ["product management", "produktmanagement", "product manager", "produktmanager", "product owner", "roadmap", "backlog"], ["agile", "requirements", "project-mgmt", "ux"]),
  c("agile", "Agile Methoden", "method", ["agile", "agil", "scrum", "kanban", "safe ", "scrum master", "sprint"], ["project-mgmt", "product-mgmt", "requirements"]),
  c("lean", "Lean / Six Sigma", "method", ["lean", "six sigma", "kaizen", "kvp", "kontinuierliche verbesserung", "continuous improvement"], ["process-mgmt", "quality"]),
  c("automation", "Prozessautomatisierung", "method", ["automatisierung", "automation", "rpa", "uipath", "power automate", "workflow-automatisierung", "workflow automation", "low-code", "low code"], ["process-mgmt", "digitalization", "scripting"]),
  c("data-analysis", "Datenanalyse", "field", ["datenanalyse", "data analysis", "data analyst", "data analytics", "datenauswertung", "reporting", "kpi", "kennzahlen", "business intelligence", " bi ", "dashboards", "analytics"], ["sql", "powerbi", "excel", "tableau", "statistics", "business-analysis", "controlling"]),
  c("data-science", "Data Science / ML", "field", ["data science", "data scientist", "machine learning", "maschinelles lernen", "deep learning", " ml ", "künstliche intelligenz", "artificial intelligence", " ki ", " ai ", "llm", "nlp"], ["python", "statistics", "data-analysis", "data-eng"]),
  c("data-eng", "Data Engineering", "field", ["data engineering", "data engineer", "etl", "data warehouse", "dwh", "data pipeline", "databricks", "snowflake", "dbt", "spark"], ["sql", "python", "cloud", "data-analysis"]),
  c("statistics", "Statistik", "method", ["statistik", "statistics", "statistical", "ökonometrie", "regression"], ["data-analysis", "data-science"]),
  c("consulting", "Beratung", "field", ["beratung", "consulting", "consultant", "berater", "advisory", "kundenberatung"], ["stakeholder", "business-analysis", "it-consulting", "presentation"]),
  c("it-consulting", "IT-Beratung", "field", ["it-beratung", "it consulting", "it consultant", "it-consultant", "technology consulting", "erp-berater", "application manager", "applikationsmanager", "application management"], ["consulting", "erp", "digitalization", "requirements"]),
  c("controlling", "Controlling / Finanzen", "field", ["controlling", "controller", "finanzen", "finance", "accounting", "buchhaltung", "buchhalter", "finanzbuchhaltung", "rechnungswesen", "budgetierung", "forecast", "financial analysis", "finanzanalyse", "treasury"], ["excel", "data-analysis", "erp"]),
  c("marketing", "Marketing", "field", ["marketing", "kampagnen", "campaign", "content marketing", "seo", "sea", "social media", "brand", "growth marketing", "crm-marketing"], ["communication", "data-analysis", "sales"]),
  c("sales", "Verkauf / Sales", "field", ["sales", "verkauf", "vertrieb", "account manager", "key account", "business development", "kundenakquise", "aussendienst", "innendienst"], ["communication", "crm", "consulting"]),
  c("hr", "Human Resources", "field", ["human resources", " hr ", "personalwesen", "recruiting", "rekrutierung", "talent acquisition", "personalentwicklung", "payroll", "hr business partner"], ["communication"]),
  c("supply-chain", "Supply Chain / Logistik", "field", ["supply chain", "logistik", "logistics", "einkauf", "procurement", "beschaffung", "disposition", "lagerbewirtschaftung", "scm"], ["erp", "process-mgmt"]),
  c("quality", "Qualitätsmanagement", "field", ["qualitätsmanagement", "quality management", "qualitätssicherung", "quality assurance", "iso 9001", "audit", "gmp", "qms"], ["process-mgmt", "lean", "compliance"]),
  c("compliance", "Compliance / Risiko", "field", ["compliance", "risk management", "risikomanagement", "regulatory", "regulatorisch", "aml", "kyc", "datenschutz", "data protection", "interne kontrolle", "iks"], ["quality", "controlling"]),
  c("customer-service", "Kundendienst", "field", ["kundendienst", "customer service", "customer support", "customer success", "kundenbetreuung", "helpdesk", "service desk", "1st level", "2nd level"], ["communication", "crm"]),
  c("software-dev", "Softwareentwicklung", "field", ["softwareentwicklung", "software development", "software engineer", "softwareentwickler", "software developer", "entwickler", "developer", "programmierung", "programming", "full stack", "fullstack", "backend", "frontend", "applikationsentwickl"], ["python", "java", "javascript", "csharp", "cloud", "devops", "testing"]),
  c("devops", "DevOps / Plattform", "field", ["devops", "ci/cd", "kubernetes", "docker", "terraform", "site reliability", "sre", "platform engineer", "infrastructure as code"], ["cloud", "software-dev", "sysadmin"]),
  c("sysadmin", "Systemtechnik / IT-Betrieb", "field", ["system engineer", "systemtechnik", "systemadministrator", "system administrator", "it-support", "it support", "netzwerk", "network engineer", "windows server", "linux", "active directory", "ict-betrieb", "it operations"], ["devops", "cloud", "security"]),
  c("security", "IT-Sicherheit", "field", ["it-sicherheit", "cyber security", "cybersecurity", "information security", "informationssicherheit", "iso 27001", "penetration", "soc analyst", "security engineer"], ["sysadmin", "compliance", "cloud"]),
  c("testing", "Testing / QA", "field", ["testing", "testmanagement", "test manager", "test engineer", "qa engineer", "testautomatisierung", "test automation", "istqb", "software tester"], ["software-dev", "requirements", "quality"]),
  c("ux", "UX / UI Design", "field", ["ux", "user experience", "ui design", "interaction design", "usability", "figma", "user research", "produktdesign", "product design"], ["product-mgmt", "frontend-web"]),
  c("engineering", "Ingenieurwesen", "field", ["maschinenbau", "mechanical engineer", "elektrotechnik", "electrical engineer", "konstruktion", "cad", "verfahrenstechnik", "automation engineer", "sps", "plc", "embedded", "entwicklungsingenieur"], ["quality", "project-mgmt"]),
  c("administration", "Administration / Sachbearbeitung", "field", ["sachbearbeiter", "sachbearbeitung", "administration", "kaufmännisch", "kauffrau", "kaufmann", "assistenz", "assistant", "office management", "backoffice", "back office", "sekretariat"], ["excel", "communication", "customer-service"]),
  c("stakeholder", "Stakeholder-Management", "soft", ["stakeholder", "anspruchsgruppen", "schnittstelle", "schnittstellenfunktion", "koordination", "interdisziplinär", "cross-functional"], ["communication", "project-mgmt", "consulting"]),
  // Werkzeuge & Technologien
  c("excel", "Excel", "tool", ["excel", "ms office", "microsoft office", "ms-office", "office 365", "m365", "tabellenkalkulation", "pivot"], ["data-analysis", "powerbi"]),
  c("sql", "SQL", "tech", ["sql", "postgresql", "postgres", "mysql", "oracle db", "t-sql", "datenbank", "database"], ["data-analysis", "data-eng", "python"]),
  c("powerbi", "Power BI", "tool", ["power bi", "powerbi", "power-bi", "dax"], ["tableau", "data-analysis", "excel"]),
  c("tableau", "Tableau / Qlik", "tool", ["tableau", "qlik", "qlikview", "qlik sense", "looker"], ["powerbi", "data-analysis"]),
  c("python", "Python", "tech", ["python", "pandas", "numpy"], ["scripting", "data-science", "data-analysis", "sql"]),
  c("scripting", "Scripting / VBA", "tech", ["vba", "makros", "scripting", "powershell", "bash", " r ", "rstudio"], ["python", "automation", "excel"]),
  c("java", "Java / Kotlin", "tech", ["java", "kotlin", "spring boot", "spring"], ["software-dev", "csharp"]),
  c("csharp", "C# / .NET", "tech", ["c#", ".net", "dotnet", "asp.net"], ["software-dev", "java"]),
  c("javascript", "JavaScript / TypeScript", "tech", ["javascript", "typescript", "node.js", "nodejs", "react", "angular", "vue", "next.js"], ["frontend-web", "software-dev"]),
  c("frontend-web", "Web-Frontend", "tech", ["html", "css", "web development", "webentwicklung", "frontend developer", "tailwind"], ["javascript", "ux"]),
  c("cloud", "Cloud (AWS/Azure/GCP)", "tech", ["aws", "azure", "gcp", "google cloud", "cloud"], ["devops", "sysadmin", "data-eng"]),
  c("erp", "ERP / SAP", "tool", ["sap", "erp", "abacus", "s/4hana", "microsoft dynamics", "dynamics 365", "navision", "business central", "oracle erp"], ["controlling", "supply-chain", "it-consulting", "process-mgmt"]),
  c("crm", "CRM / Salesforce", "tool", ["crm", "salesforce", "hubspot", "dynamics crm"], ["sales", "marketing", "customer-service"]),
  c("jira", "Jira / Confluence", "tool", ["jira", "confluence", "azure devops", "atlassian"], ["agile", "requirements", "project-mgmt"]),
  c("servicenow", "ServiceNow / ITIL", "tool", ["servicenow", "itil", "itsm", "service management"], ["sysadmin", "process-mgmt", "customer-service"]),
  c("visio", "Prozessmodellierung (Tools)", "tool", ["visio", "signavio", "camunda", "aris", "adonis", "bizagi", "miro", "lucidchart"], ["process-mgmt", "requirements"]),
  // Soft Skills
  c("communication", "Kommunikation", "soft", ["kommunikation", "communication", "kommunikationsstark", "kommunikativ", "präsentieren", "verhandlungssicher"], ["stakeholder", "presentation"]),
  c("presentation", "Präsentation / Moderation", "soft", ["präsentation", "presentation", "moderation", "workshops", "workshop", "schulung", "training durchführen"], ["communication", "consulting"]),
  c("analytical", "Analytisches Denken", "soft", ["analytisch", "analytical", "strukturiert", "structured", "problemlösung", "problem solving", "konzeptionell", "vernetztes denken"], ["business-analysis", "data-analysis"]),
  c("teamwork", "Teamfähigkeit", "soft", ["teamfähig", "teamplayer", "team player", "teamwork", "zusammenarbeit", "collaboration"], ["communication"]),
  c("leadership", "Führung", "soft", ["führungserfahrung", "leadership", "teamleitung", "teamleiter", "team lead", "führungsperson", "personalführung", "people management", "mitarbeiterführung"], ["stakeholder", "project-mgmt"]),
  c("independent", "Selbstständigkeit", "soft", ["selbstständig", "selbständig", "eigenverantwortlich", "eigeninitiative", "proaktiv", "proactive", "self-starter", "hands-on"], []),
  // Branchen
  c("ind-banking", "Banken / Finanzdienstleistung", "industry", ["bank", "banken", "bankwesen", "banking", "finanzdienstleist", "financial services", "wealth management", "asset management", "private banking", "fintech", "vermögensverwaltung"], ["ind-insurance", "controlling", "compliance"]),
  c("ind-insurance", "Versicherung", "industry", ["versicherung", "insurance", "krankenkasse", "krankenversicher", "vorsorge", "pensionskasse", "rückversicher", "reinsurance"], ["ind-banking"]),
  c("ind-pharma", "Pharma / Life Sciences", "industry", ["pharma", "life science", "biotech", "medtech", "medizintechnik", "medical device", "klinische", "clinical"], ["ind-health", "quality"]),
  c("ind-health", "Gesundheitswesen", "industry", ["spital", "gesundheitswesen", "healthcare", "klinik", "pflege", "spitex", "hospital"], ["ind-pharma"]),
  c("ind-public", "Öffentliche Verwaltung", "industry", ["öffentliche verwaltung", "stadtverwaltung", "bundesverwaltung", "kantonale verwaltung", "kantonsverwaltung", "öffentliche hand", "public sector", "behörde", "bundesamt"], ["ind-education"]),
  c("ind-education", "Bildung / Forschung", "industry", ["hochschule", "universität", "university", "fachhochschule", "eth", "bildung", "forschung", "research institute", "schule"], ["ind-public"]),
  c("ind-it", "IT / Software", "industry", ["softwareunternehmen", "software company", "saas", "it-dienstleist", "it services", "tech company", "startup", "scale-up"], ["ind-telecom", "software-dev"]),
  c("ind-telecom", "Telekommunikation", "industry", ["telekommunikation", "telecom", "telco", "mobilfunk"], ["ind-it"]),
  c("ind-industry", "Industrie / Maschinenbau", "industry", ["industrie", "manufacturing", "produktion", "fertigung", "maschinenindustrie", "industrial"], ["engineering", "supply-chain", "ind-energy"]),
  c("ind-retail", "Detailhandel / Konsumgüter", "industry", ["detailhandel", "retail", "e-commerce", "konsumgüter", "consumer goods", "fmcg", "onlineshop", "grosshandel"], ["marketing", "supply-chain", "ind-logistics"]),
  c("ind-logistics", "Transport / Logistik", "industry", ["transport", "öffentlicher verkehr", "bahn", "railway", "aviation", "luftfahrt", "spedition", "mobility", "mobilität"], ["supply-chain", "ind-retail"]),
  c("ind-energy", "Energie / Cleantech", "industry", ["energiewirtschaft", "energieversorg", "energiebranche", "energy sector", "energy company", "strombranche", "cleantech", "erneuerbare", "renewable", "utilities"], ["ind-industry", "ind-construction"]),
  c("ind-construction", "Bau / Immobilien", "industry", ["bau", "construction", "immobilien", "real estate", "architektur", "facility management", "gebäudetechnik"], ["ind-energy", "engineering"]),
  c("ind-consulting", "Unternehmensberatung", "industry", ["unternehmensberatung", "management consulting", "big four", "wirtschaftsprüfung", "audit firm", "treuhand"], ["consulting", "it-consulting"]),
  c("ind-tourism", "Tourismus / Gastronomie", "industry", ["tourismus", "hotel", "gastronomie", "hospitality", "travel"], []),
  c("ind-media", "Medien / Kommunikation", "industry", ["medien", "media", "verlag", "publishing", "agentur", "agency", "werbung"], ["marketing"]),
  c("ind-crypto", "Krypto / Blockchain", "industry", ["blockchain", "crypto", "krypto", "web3", "defi", "digital assets"], ["ind-banking", "ind-it"]),
  c("ind-gambling", "Glücksspiel", "industry", ["glücksspiel", "gambling", "casino", "betting", "igaming", "sportwetten"], []),
  c("ind-tobacco", "Tabak", "industry", ["tabak", "tobacco", "zigarette"], []),
  c("ind-defense", "Rüstung", "industry", ["rüstung", "defence", "defense", "wehrtechnik"], []),
];

export const CONCEPT_BY_ID: Record<string, Concept> = Object.fromEntries(CONCEPTS.map((x) => [x.id, x]));

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Vorab kompilierte Muster: Aliasse müssen an Wortgrenzen beginnen, dürfen aber
// deutsche Komposita fortsetzen ("prozessmanagement" trifft "Prozessmanagements").
const PATTERNS: { id: string; re: RegExp }[] = CONCEPTS.map((x) => ({
  id: x.id,
  re: new RegExp(
    x.aliases
      .map((a) => {
        const t = a.trim();
        const padded = a.startsWith(" ") && a.endsWith(" ");
        const body = escapeRe(t);
        return padded || t.length <= 4 ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : `(?<![\\p{L}\\p{N}])${body}`;
      })
      .join("|"),
    "iu",
  ),
}));

const GLOBAL: Record<string, RegExp> = Object.fromEntries(PATTERNS.map((p) => [p.id, new RegExp(p.re.source, "giu")]));

/** Wie oft wird ein Konzept in einem Text erwähnt (über alle seine Begriffe)? Für die Relevanz in der Suche. */
export function conceptMentions(id: string, text: string): number {
  const re = GLOBAL[id];
  return re && text ? (text.match(re)?.length ?? 0) : 0;
}

/** Liefert die Konzept-IDs, die in einem Text vorkommen. */
export function extractConcepts(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const p of PATTERNS) if (p.re.test(text)) out.push(p.id);
  return out;
}

export function conceptLabel(id: string): string {
  return CONCEPT_BY_ID[id]?.label ?? id;
}

/**
 * Semantische Abdeckung: Wie gut deckt `have` die geforderten Konzepte `wanted` ab?
 * Exakter Treffer = 1, verwandtes Konzept = 0.55. Liefert 0…1 sowie die Zuordnung.
 */
export function coverage(wanted: string[], have: string[]): { ratio: number; exact: string[]; related: string[]; missing: string[] } {
  const haveSet = new Set(have);
  const exact: string[] = [], related: string[] = [], missing: string[] = [];
  let sum = 0;
  for (const w of wanted) {
    if (haveSet.has(w)) { exact.push(w); sum += 1; continue; }
    const rel = CONCEPT_BY_ID[w]?.related ?? [];
    const back = have.some((h) => (CONCEPT_BY_ID[h]?.related ?? []).includes(w));
    if (rel.some((r) => haveSet.has(r)) || back) { related.push(w); sum += 0.55; continue; }
    missing.push(w);
  }
  return { ratio: wanted.length ? sum / wanted.length : 0, exact, related, missing };
}

/** Symmetrische Ähnlichkeit zweier Konzeptmengen (0…1). */
export function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  return (coverage(a, b).ratio + coverage(b, a).ratio) / 2;
}

export const INDUSTRY_CONCEPTS = CONCEPTS.filter((x) => x.category === "industry");
export const SKILL_CONCEPTS = CONCEPTS.filter((x) => x.category !== "industry");
