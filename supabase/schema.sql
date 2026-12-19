-- ZU Projects — feedback storage schema for Supabase (Postgres).
-- Run this once in: Supabase Dashboard -> SQL Editor -> New query.
--
-- Security model
--   * The public website NEVER talks to this table directly. Visitors submit
--     through the `submit-feedback` Edge Function, which validates input and
--     inserts using the service-role key (kept server-side only).
--   * Row Level Security is enabled and the anon role has no access at all.
--   * Only users listed in public.admins (and signed in) can read, update
--     or delete feedback. Authorization is enforced by the database itself.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- feedback --
create table if not exists public.feedback (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  status            text not null default 'pending'
                      check (status in ('pending', 'reviewing', 'resolved')),
  category          text not null
                      check (category in ('bug', 'feature', 'feedback', 'compatibility', 'other')),
  project_slug      text not null check (char_length(project_slug) between 1 and 100),
  project_title     text not null default '' check (char_length(project_title) <= 150),
  title             text not null check (char_length(title) between 3 and 120),
  description       text not null check (char_length(description) between 10 and 5000),
  name              text check (name is null or char_length(name) <= 80),
  contact_email     text check (contact_email is null or char_length(contact_email) <= 254),
  minecraft_version text check (minecraft_version is null or char_length(minecraft_version) <= 32),
  loader            text check (loader is null or loader in ('fabric', 'forge', 'neoforge', 'quilt', 'other')),
  project_version   text check (project_version is null or char_length(project_version) <= 64),
  ip_hash           text,  -- salted SHA-256 of the sender IP, used only for rate limiting
  user_agent        text check (user_agent is null or char_length(user_agent) <= 300)
);

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);
create index if not exists feedback_status_idx on public.feedback (status);
create index if not exists feedback_ip_recent_idx on public.feedback (ip_hash, created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists feedback_touch_updated_at on public.feedback;
create trigger feedback_touch_updated_at
  before update on public.feedback
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------ admins --
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- --------------------------------------------------------------- RLS rules --
alter table public.feedback enable row level security;
alter table public.admins enable row level security;

revoke all on public.feedback from anon, authenticated;
revoke all on public.admins from anon, authenticated;
grant select, update, delete on public.feedback to authenticated;

drop policy if exists "admins read feedback" on public.feedback;
create policy "admins read feedback" on public.feedback
  for select to authenticated using (public.is_admin());

drop policy if exists "admins update feedback" on public.feedback;
create policy "admins update feedback" on public.feedback
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins delete feedback" on public.feedback;
create policy "admins delete feedback" on public.feedback
  for delete to authenticated using (public.is_admin());

-- No policies on public.admins: nobody can read or edit it through the API.
-- Add yourself from the SQL editor (see README):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
