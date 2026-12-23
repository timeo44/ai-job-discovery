-- Nutzungszähler für die KI-Function (Rate Limits je Konto).
-- Ausführen: Supabase Dashboard → SQL Editor → einfügen → Run. Idempotent.
-- Geschrieben wird nur vom Backend (Service Role); Nutzer dürfen ihre eigenen Zeilen lesen.

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_time_idx on public.ai_usage(user_id, created_at desc);

alter table public.ai_usage enable row level security;
drop policy if exists "own rows read" on public.ai_usage;
create policy "own rows read" on public.ai_usage for select to authenticated using (user_id = (select auth.uid()));
