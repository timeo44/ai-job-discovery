"use client";

// Schlanke Mehrsprachigkeit: Der deutsche Text ist der Schlüssel. Fehlt eine
// Übersetzung, wird Deutsch angezeigt. Übersetzt sind Navigation, Seitentitel und
// zentrale Bedienelemente; Fliesstexte und KI-Erklärungen sind derzeit nur deutsch.

import { useStore } from "./store";

type Lang = "en" | "fr" | "it";

const DICT: Record<string, Record<Lang, string>> = {
  "Dashboard": { en: "Dashboard", fr: "Tableau de bord", it: "Dashboard" },
  "Jobkarte": { en: "Job map", fr: "Carte des emplois", it: "Mappa lavori" },
  "Jobsuche": { en: "Job search", fr: "Recherche", it: "Ricerca" },
  "Meine Matches": { en: "My matches", fr: "Mes correspondances", it: "I miei match" },
  "Gespeicherte Jobs": { en: "Saved jobs", fr: "Emplois enregistrés", it: "Lavori salvati" },
  "Meine Bewerbungen": { en: "My applications", fr: "Mes candidatures", it: "Le mie candidature" },
  "KI-Assistent": { en: "AI assistant", fr: "Assistant IA", it: "Assistente IA" },
  "Statistiken": { en: "Statistics", fr: "Statistiques", it: "Statistiche" },
  "Mein Profil": { en: "My profile", fr: "Mon profil", it: "Il mio profilo" },
  "Dokumente": { en: "Documents", fr: "Documents", it: "Documenti" },
  "Einstellungen": { en: "Settings", fr: "Paramètres", it: "Impostazioni" },
  "Abmelden": { en: "Sign out", fr: "Se déconnecter", it: "Esci" },
  "Jetzt suchen": { en: "Search now", fr: "Rechercher", it: "Cerca ora" },
  "Suche läuft …": { en: "Searching …", fr: "Recherche …", it: "Ricerca …" },
  "Benachrichtigungen": { en: "Notifications", fr: "Notifications", it: "Notifiche" },
  "Karte": { en: "Map", fr: "Carte", it: "Mappa" },
  "Liste": { en: "List", fr: "Liste", it: "Elenco" },
  "Suche": { en: "Search", fr: "Recherche", it: "Ricerca" },
  "Bewerbungen": { en: "Applications", fr: "Candidatures", it: "Candidature" },
  "Mehr": { en: "More", fr: "Plus", it: "Altro" },
  "Filter": { en: "Filters", fr: "Filtres", it: "Filtri" },
  "Stellen": { en: "jobs", fr: "postes", it: "posti" },
  "Anmelden": { en: "Sign in", fr: "Se connecter", it: "Accedi" },
  "E-Mail": { en: "Email", fr: "E-mail", it: "E-mail" },
  "Passwort": { en: "Password", fr: "Mot de passe", it: "Password" },
  "Mit Google anmelden": { en: "Sign in with Google", fr: "Se connecter avec Google", it: "Accedi con Google" },
  "Konto erstellen": { en: "Create account", fr: "Créer un compte", it: "Crea account" },
  "Beste Matches": { en: "Best matches", fr: "Meilleures correspondances", it: "Migliori match" },
  "Neu für dich": { en: "New for you", fr: "Nouveau pour vous", it: "Nuovi per te" },
  "Heute veröffentlicht": { en: "Published today", fr: "Publié aujourd’hui", it: "Pubblicati oggi" },
  "In deiner Nähe": { en: "Near you", fr: "Près de chez vous", it: "Vicino a te" },
  "Remote-Arbeit": { en: "Remote work", fr: "Télétravail", it: "Lavoro da remoto" },
  "Kürzlich angesehen": { en: "Recently viewed", fr: "Consultés récemment", it: "Visti di recente" },
  "Sortiert nach Match-Score": { en: "Sorted by match score", fr: "Trié par score", it: "Ordinati per punteggio" },
};

export function useT(): (de: string) => string {
  const lang = useStore((s) => s.settings.language);
  return (de) => (lang === "de" ? de : DICT[de]?.[lang] ?? de);
}
