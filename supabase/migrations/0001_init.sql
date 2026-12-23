-- AI Job Discovery – Datenmodell
-- Ausführen: Supabase Dashboard → SQL Editor → gesamten Inhalt einfügen → Run.
-- Das Skript ist idempotent und kann erneut ausgeführt werden.
--
-- Benutzer liegen in auth.users (Supabase Auth). Passwörter werden dort gehasht
-- gespeichert und stehen nirgends in diesem Repository.
-- Jede nutzerbezogene Tabelle ist per Row Level Security auf auth.uid() beschränkt.

-- ───────────────────────── Nutzerbezogene Tabellen ─────────────────────────

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text, city text, postal_code text, lat double precision, lng double precision,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_skills (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null check (category in ('skill', 'software', 'soft'))
);
create index if not exists user_skills_user_idx on public.user_skills(user_id);

-- Präferenzen inkl. Gewichtung je Kriterium (data), Matching-Gewichte (weights)
-- und aus dem Verhalten gelernte Präferenzen (learned).
create table if not exists public.preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  weights jsonb,
  learned jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.cv_versions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text, file_name text, storage_path text,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Gemerkte / ausgeblendete Stellen (saved_jobs) samt Zeitstempeln in data.
create table if not exists public.job_interactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null,
  saved boolean not null default false,
  hidden boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create table if not exists public.applications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text, status text,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text, read_at timestamptz,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.search_agents (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.search_history (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Vom Hintergrunddienst berechnete Scores (für Benachrichtigungen/E-Mail).
create table if not exists public.match_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null,
  score int not null,
  data jsonb,
  computed_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

do $$
declare t text;
begin
  foreach t in array array['profiles','user_skills','preferences','user_settings','cv_versions','documents',
                           'job_interactions','applications','notifications','search_agents','search_history','match_scores']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create index if not exists %I on public.%I(user_id)', t || '_user_id_idx', t);
  end loop;
end $$;

-- ───────────────────────── Gemeinsamer Stellenbestand ─────────────────────────
-- Wird ausschliesslich vom Backend-Dienst (Service Role) geschrieben.
-- Angemeldete Nutzer dürfen nur lesen; anonyme Besucher sehen nichts.

create table if not exists public.companies (
  id text primary key,            -- normalisierter Firmenname
  name text not null,
  logo_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.sources (
  id text primary key,
  name text not null,
  kind text not null,
  last_run_at timestamptz,
  last_status text,
  last_count int,
  last_message text
);

create table if not exists public.jobs (
  id text primary key,
  fingerprint text not null,
  title text not null,
  company text not null,
  company_id text references public.companies(id) on delete set null,
  location text, canton text, lat double precision, lng double precision,
  remote text, status text not null default 'active',
  published_at timestamptz, expires_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_checked_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists jobs_status_idx on public.jobs(status);

-- Eine Zeile je Originalinserat; mehrere Inserate können auf dieselbe Stelle zeigen (Dubletten).
create table if not exists public.job_postings (
  job_id text not null references public.jobs(id) on delete cascade,
  source_id text not null,
  external_id text not null,
  url text not null,
  published_at timestamptz,
  last_seen_at timestamptz,
  primary key (source_id, external_id)
);
create index if not exists job_postings_job_idx on public.job_postings(job_id);

create table if not exists public.ingest_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  trigger text not null,
  report jsonb, sources jsonb
);

do $$
declare t text;
begin
  foreach t in array array['companies','sources','jobs','job_postings','ingest_runs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read for signed-in users" on public.%I', t);
    execute format('create policy "read for signed-in users" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- ───────────────────────── Dokumentenspeicher ─────────────────────────
-- Privater Bucket. Pfadschema: <user_id>/<dokument_id>/<dateiname>.
-- Zugriff nur auf den eigenen Ordner; Downloads laufen über kurzlebige signierte URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "documents: own folder read" on storage.objects;
drop policy if exists "documents: own folder insert" on storage.objects;
drop policy if exists "documents: own folder update" on storage.objects;
drop policy if exists "documents: own folder delete" on storage.objects;

create policy "documents: own folder read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents: own folder insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents: own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents: own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
