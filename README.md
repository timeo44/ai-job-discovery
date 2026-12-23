# AI Job Discovery

Persönliche Jobsuche für den Schweizer Arbeitsmarkt: Die App sammelt Stellen aus offiziellen APIs und öffentlichen Karriere-Feeds, führt Dubletten zusammen, bewertet jede Stelle nachvollziehbar gegen dein Profil (0–100 %) und zeigt die Treffer auf einer Karte und in einer nach Match sortierten Liste.

- **Frontend:** Next.js (statischer Export), React, TypeScript, Tailwind, MapLibre – veröffentlicht auf GitHub Pages
- **Backend:** Supabase (Auth, PostgreSQL mit Row Level Security, privater Dateispeicher, Edge Functions)
- **Hintergrunddienst:** GitHub Actions ruft nach Zeitplan die Jobsuche auf
- **KI:** Claude API, ausschliesslich über eine Edge Function; ohne KI arbeitet alles regelbasiert weiter

## Inhalt

1. [Architektur](#architektur)
2. [Einmalige Einrichtung](#einmalige-einrichtung)
3. [Lokale Installation](#lokale-installation)
4. [Jobquellen](#jobquellen)
5. [Weitere Jobplattformen integrieren](#weitere-jobplattformen-integrieren)
6. [Matching](#matching)
7. [Nutzung](#nutzung)
8. [Sicherheit und Datenschutz](#sicherheit-und-datenschutz)
9. [Grenzen und offene Punkte](#grenzen-und-offene-punkte)

## Architektur

```
Browser ── GitHub Pages (statische App-Hülle, keine Daten)
   │
   ├── Supabase Auth ............ Anmeldung (E-Mail + Passwort, optional Google)
   ├── Supabase Postgres ........ Profil, Präferenzen, Bewerbungen … (RLS: nur eigenes Konto)
   ├── Supabase Storage ......... Lebensläufe und Dokumente (privater Bucket)
   └── Supabase Edge Functions
         ├── ingest ............. Jobsuche: Quellen abfragen, abgleichen, speichern
         ├── ai ................. KI-Analyse, Bewerbungsassistent, Chat (API-Schlüssel nur hier)
         └── account ............ Konto samt Daten löschen

GitHub Actions
   ├── deploy.yml ............... baut und veröffentlicht das Frontend bei jedem Push auf main
   └── ingest.yml ............... ruft alle 6 Stunden die Function `ingest` auf
```

| Pfad | Inhalt |
|---|---|
| `src/app/*` | Seiten (Dashboard, Jobkarte, Jobsuche, Matches, Gespeichert, Bewerbungen, Assistent, Statistiken, Profil, Dokumente, Einstellungen, Onboarding) |
| `src/components/*` | Karte, Listen, Filter, Detailansicht, Formulare, App-Rahmen mit Login |
| `src/lib/*` | Datenhaltung (`repo.ts`), Zustand (`store.ts`), KI-Client, Dokument-Textauslese |
| `supabase/functions/_shared/core/*` | Kernlogik, die im Browser **und** in den Edge Functions läuft: Quellen-Adapter, Normalisierung, Dubletten, Matching, CV-Analyse, Sprachsuche |
| `supabase/functions/{ingest,ai,account}` | Backend-Dienste |
| `supabase/migrations/0001_init.sql` | Datenmodell, Zugriffsregeln, Speicher-Bucket |

## Einmalige Einrichtung

Diese Schritte brauchen deine eigenen Konten und sind deshalb nicht automatisiert. Ohne sie zeigt die veröffentlichte App nur einen Einrichtungshinweis – sie ist dann nicht benutzbar und enthält keine Daten.

### 1. Supabase-Projekt und Datenbank

1. Auf [supabase.com](https://supabase.com) ein Projekt anlegen (Region z. B. Zürich oder Frankfurt).
2. **SQL Editor** öffnen, den Inhalt von [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) einfügen und ausführen. Das legt alle Tabellen, die Zugriffsregeln und den privaten Bucket `documents` an.

### 2. Authentifizierung und Passwort

Das Passwort wird **nur** in Supabase gesetzt. Es steht weder im Quellcode noch im Frontend noch in diesem Repository.

1. **Authentication → Users → Add user → Create new user**: deine E-Mail-Adresse und dein gewünschtes Passwort eintragen, «Auto Confirm User» aktivieren.
2. **Authentication → Sign In / Providers → Email**: «Allow new users to sign up» **deaktivieren**, damit sich niemand sonst registrieren kann.
3. **Authentication → URL Configuration**: als *Site URL* und unter *Redirect URLs* die Adresse der App eintragen, z. B. `https://<github-user>.github.io/ai-job-discovery/`.
4. Optional Google-Login: Provider «Google» aktivieren (OAuth-Client in der Google Cloud Console anlegen) und die Repository-Variable `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true` setzen.

Supabase kann sehr kurze oder in Datenlecks bekannte Passwörter ablehnen (Authentication → Policies). Wähle in dem Fall ein längeres Passwort; ändern lässt es sich jederzeit in der Benutzerverwaltung.

### 3. Frontend mit dem Backend verbinden

In GitHub unter **Settings → Secrets and variables → Actions → Variables** anlegen:

| Variable | Wert |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ebenda, `anon` / `publishable` key |

Beide Werte sind für den Browser bestimmt und dürfen öffentlich sein: Der Anon-Key erlaubt nur, was die Zugriffsregeln einem angemeldeten Konto gestatten. Den `service_role`-Key **niemals** hier eintragen.

Danach unter **Actions → «Frontend auf GitHub Pages veröffentlichen» → Run workflow** neu bauen.

### 4. Edge Functions bereitstellen

Mit der [Supabase CLI](https://supabase.com/docs/guides/cli):

```bash
supabase login
supabase link --project-ref <projekt-ref>
supabase functions deploy ingest ai account
```

Secrets setzen (Werte nie in Dateien schreiben):

```bash
supabase secrets set CRON_SECRET="$(openssl rand -hex 32)"
supabase secrets set ANTHROPIC_API_KEY=<schlüssel>     # optional, für die KI-Funktionen
supabase secrets set ADZUNA_APP_ID=<id> ADZUNA_APP_KEY=<key>   # optional
supabase secrets set JOOBLE_API_KEY=<key>              # optional
```

Den Wert von `CRON_SECRET` zusätzlich als **GitHub-Secret** `CRON_SECRET` hinterlegen (Settings → Secrets and variables → Actions → Secrets), damit der Hintergrunddienst die Jobsuche auslösen darf.

Ohne Edge Functions funktioniert die App trotzdem: Die Jobsuche läuft dann im Browser über die Quellen, die das erlauben, und die KI-Funktionen arbeiten regelbasiert.

### 5. KI-API konfigurieren

- Schlüssel in der [Claude Console](https://platform.claude.com/) erstellen und als Secret `ANTHROPIC_API_KEY` setzen (siehe oben).
- Modell: Standard ist `claude-opus-5-6`; mit dem Secret `AI_MODEL` lässt sich ein anderes wählen (z. B. `claude-sonnet-5-6` für geringere Kosten). `claude-opus-5-6` setzt eine 30-tägige Datenaufbewahrung beim Anbieter voraus; mit «Zero Data Retention» `claude-opus-5-5` verwenden.
- Die KI ist in der App standardmässig eingeschaltet und lässt sich unter **Einstellungen → KI-Dienst** abschalten; dann verlassen Lebenslauf- und Profilinhalte das Konto nicht.
- **Nutzungslimits je Konto:** 30 KI-Anfragen pro Stunde, 150 pro Tag, 15 Lebenslauf-Analysen pro Tag. Anpassbar über die Secrets `AI_LIMIT_HOUR`, `AI_LIMIT_DAY`, `AI_LIMIT_CV_DAY`. Dafür [`supabase/migrations/0002_ai_usage.sql`](supabase/migrations/0002_ai_usage.sql) im SQL Editor ausführen; ohne diese Tabelle zählt die Function nur je laufender Instanz.

### 6. Optional: E-Mail-Benachrichtigungen

Secrets `RESEND_API_KEY`, `MAIL_FROM` (verifizierte Absenderadresse bei [Resend](https://resend.com)) und `APP_URL` setzen und in der App die E-Mail-Benachrichtigungen einschalten. Ohne diese Secrets wird nichts versendet.

## Lokale Installation

Voraussetzung: Node.js 20 oder neuer.

```bash
npm install
cp .env.example .env.local   # Supabase-URL und Anon-Key eintragen
npm run dev
```

Zum Ausprobieren ohne Backend gibt es einen Entwicklungsmodus ohne Anmeldung, der alles im Speicher des Browsers hält:

```bash
npm run dev:demo             # http://localhost:3210
```

Dieser Modus wird nur aktiv, wenn `NEXT_PUBLIC_DEMO_MODE=true` gesetzt ist **und** kein Backend konfiguriert ist. Der Deploy-Workflow setzt die Variable nicht.

Weitere Befehle: `npm run typecheck`, `npm run build` (statischer Export nach `out/`).

## Jobquellen

Abgefragt werden ausschliesslich offizielle APIs und öffentliche, für die maschinelle Nutzung vorgesehene Feeds.

| Quelle | Art | Hinweis |
|---|---|---|
| Greenhouse | Karriereseiten-Feed | Firmenkennungen in den Einstellungen; voreingestellt: Scandit, On, Proton, Ledgy |
| Lever | Karriereseiten-Feed | voreingestellt: SwissBorg |
| SmartRecruiters | Karriereseiten-Feed | Firmenkennungen in den Einstellungen |
| Personio | Karriereseiten-Feed (XML) | nur über das Backend |
| Arbeitnow | öffentliche API | Rückverlinkung auf das Original |
| Remotive | öffentliche API | standardmässig aus |
| Adzuna | API mit kostenlosem Schlüssel | nur über das Backend; aggregiert viele Schweizer Stellenbörsen |
| Jooble | API mit Schlüssel | nur über das Backend |

**Nicht automatisch ausgelesen** werden LinkedIn, Indeed, jobs.ch, jobup.ch, JobScout24, Google for Jobs, Glassdoor, jobs.admin.ch, ostjob.ch, Jobwinner, Michael Page, Adecco, Randstad, Manpower, SwissDevJobs und Job-Room. Diese Plattformen bieten keine frei nutzbare Schnittstelle, und ihre Nutzungsbedingungen untersagen automatisiertes Auslesen. Die App führt sie als «nur Link»: Unter *Einstellungen → Jobquellen* öffnet ein Klick die vorbereitete Suche direkt auf der Plattform. Die breiteste Abdeckung des Schweizer Markts erreichst du über die Adzuna-API und über die Karriere-Feeds deiner Wunschfirmen.

Jede angezeigte Stelle stammt aus einer dieser Quellen und verlinkt auf das Originalinserat. Fehlende Angaben (z. B. Gehalt) werden als «nicht angegeben» ausgewiesen und nicht geschätzt. Acht frei erfundene Beispielstellen lassen sich in den Einstellungen einblenden; sie sind als «Beispiel» markiert und haben keinen Bewerbungslink.

Dubletten werden über einen Fingerabdruck (Titel, Firma, Ort) und Textähnlichkeit zusammengeführt; alle Originalquellen bleiben an der Stelle sichtbar. Verschwindet ein Inserat aus einer erfolgreich abgefragten Quelle, gilt es als entfernt; überschrittene Fristen als abgelaufen; Textänderungen als aktualisiert.

## Weitere Jobplattformen integrieren

Jede Quelle ist ein Adapter in [`supabase/functions/_shared/core/sources.ts`](supabase/functions/_shared/core/sources.ts):

```ts
const meinePlattform: SourceAdapter = {
  id: "meineplattform",
  name: "Meine Plattform",
  kind: "public-api",            // oder "company-feed" | "keyed-api"
  homepage: "https://…",
  note: "Bedingungen der Schnittstelle in einem Satz",
  browserCapable: true,          // nur wenn die API CORS erlaubt und keinen Schlüssel braucht
  ready: (ctx) => true,          // oder Begründung als Text, warum der Adapter nicht laufen kann
  fetchJobs: async (ctx) => {
    const data = await (await ctx.fetch("https://…")).json();
    return data.jobs.map((j) => ({ sourceId: "meineplattform", sourceName: "Meine Plattform", externalId: String(j.id), url: j.url, title: j.title, company: j.company, location: j.location, descriptionHtml: j.description, publishedAt: j.date }));
  },
};
```

1. Adapter schreiben und in die Liste `ADAPTERS` eintragen.
2. In `DEFAULT_SOURCE_CONFIG.enabled` den Standard (an/aus) festlegen.
3. Braucht die API einen Schlüssel: als Supabase-Secret ablegen und in `supabase/functions/ingest/index.ts` in `config.secrets` durchreichen.
4. `supabase functions deploy ingest`.

Normalisierung, Dubletten-Erkennung, Abgleich und Matching greifen danach automatisch. Bitte nur Schnittstellen anbinden, deren Nutzungsbedingungen das erlauben.

## Matching

Elf Faktoren, jeweils 0–100: Kompetenzen, Berufserfahrung, Ausbildung, Sprachen, Gehalt, Standort und Pendelzeit, Arbeitspensum, Arbeitsmodell, Branche, Interessen und Ziele, Entwicklungspotenzial. Begriffe werden über eine Konzept-Taxonomie verglichen («Prozessoptimierung» passt zu «Lean» und «Business Process Management»), nicht nur wörtlich.

- Faktoren ohne Angabe in der Anzeige (z. B. Gehalt) werden **ausgeklammert**, nicht bestraft, und in der Detailansicht aufgeführt.
- Die Wichtigkeit je Kriterium (zwingend … unwichtig) verschiebt die Gewichte; eine verletzte zwingende Vorgabe deckelt den Score bei 45 %, ein Ausschlusskriterium setzt ihn auf 0.
- Liegen nur wenige Faktoren vor, wird der Score Richtung 50 % gedämpft.
- Aus Speichern, Bewerben und Ausblenden lernt die App Vorlieben; einsehbar und löschbar unter *Gespeicherte Jobs*.
- Die Gewichte sind unter *Mein Profil* einstellbar.

Pendelzeiten sind Schätzungen aus der Luftlinie; die echte ÖV-Fahrzeit lässt sich je Stelle über den offiziellen Fahrplan (transport.opendata.ch) abfragen.

## Nutzung

1. Anmelden, im Onboarding Lebenslauf hochladen (PDF, DOCX, TXT), erkannte Angaben prüfen, Präferenzen setzen.
2. **Dashboard / Jobkarte**: Karte und Liste sind synchron; Marker zeigen den Score (dunkelgrün ≥ 90, hellgrün ≥ 80, gelb ≥ 65, orange ≥ 50, grau darunter).
3. **Jobsuche**: Filter oder Freitext wie «Junior-Jobs in Digitalisierung, max. 45 Minuten ab Winterthur, mind. 80'000». Die Sprachsuche versteht Tätigkeitsfelder, Stichwörter, Firmennamen aus dem Bestand, Orte, Pendelzeit ab einem Ort, Gehalt (auch «100k» oder Monatslohn), Pensum, Stufe und Verneinungen («ohne Führungsverantwortung», «kein Praktikum», «nicht remote»). Stellen, die bei Gehalt, Pensum, Stufe oder Distanz abweichen oder ein Thema nur am Rande erwähnen, werden nicht ausgeblendet, sondern hinter den exakten Treffern mit einem Hinweis gezeigt; «Nur exakte Treffer» im Filter blendet sie aus.
4. **Detailansicht**: Analyse mit Stärken, Schwächen, fehlenden Qualifikationen; Bewerbungsassistent; Originallink.
5. **Meine Bewerbungen**: Board mit zehn Status, Notizen, Fristen. Die App versendet nie selbst Bewerbungen.
6. **Einstellungen**: Suchfrequenz, Benachrichtigungen, Quellen, KI-Zustimmung, Datenexport, Löschung.

## Sicherheit und Datenschutz

- **Anmeldung** über Supabase Auth; Passwörter liegen dort gehasht. Ohne gültige Sitzung liefert die Datenbank keine Zeile und der Speicher keine Datei – das erzwingt der Server, nicht das Frontend.
- **Row Level Security** auf allen Nutzertabellen (`user_id = auth.uid()`); der Stellenbestand ist nur für angemeldete Konten lesbar und nur vom Backend beschreibbar.
- **Dokumente** liegen in einem privaten Bucket unter `<user_id>/…`; Downloads laufen über kurzlebige signierte Links.
- **API-Schlüssel** (KI, Adzuna, Jooble, Resend, Service Role) existieren nur als Supabase-Secrets.
- **Keine Weitergabe an Jobplattformen:** Abfragen enthalten höchstens Suchbegriffe, nie Profil- oder Kontaktdaten. An den KI-Dienst gehen Profilinhalte nur, solange die KI in den Einstellungen eingeschaltet ist (Standard: an).
- **Deine Rechte:** JSON-Export aller Daten, Löschen einzelner oder aller Dokumente, Löschen des Kontos samt Daten, Abmelden.
- Weitere Dienste, die der Browser direkt anspricht: OpenFreeMap (Kartenkacheln), Nominatim (Ortssuche; nur der eingegebene Ortsname), transport.opendata.ch (Fahrplan; nur Start- und Zielort).

## Grenzen und offene Punkte

- **GitHub Pages ist öffentlich.** Die App-Hülle (HTML, JavaScript) kann jede Person laden; sie enthält keine Daten und keine Geheimnisse. Geschützt sind die Daten, nicht der Code. Wer die Hülle selbst verbergen will, braucht ein Hosting mit Zugriffsschutz.
- **Edge Functions sind nicht gegen ein echtes Supabase-Projekt getestet.** Frontend, Kernlogik und die Browser-Jobsuche sind gebaut und geprüft; `ingest`, `ai` und `account` wurden ohne Laufzeittest geschrieben. Nach dem ersten Deployment die Logs prüfen (`supabase functions logs <name>`).
- **Abdeckung:** Ohne Adzuna-Schlüssel stammen die Stellen aus den Karriere-Feeds einzelner Firmen und aus Arbeitnow. Die grossen Schweizer Portale sind bewusst nur verlinkt.
- **Mehrsprachigkeit:** Navigation und zentrale Bedienelemente sind auf DE/EN/FR/IT verfügbar, Fliesstexte und Erklärungen nur auf Deutsch.
- **Push-Benachrichtigungen** erscheinen nur, solange die App in einem Tab geöffnet ist (kein Service Worker).
- **Pendelzeit** ist ohne Fahrplanabfrage eine Schätzung aus der Luftlinie.
- **Unternehmensgrösse, Weiterbildungsangebote, Startdatum** fliessen nur ein, soweit die Anzeige sie nennt; viele Feeds liefern das nicht.
