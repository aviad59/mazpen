-- ============================================================
-- Topic settings for the statistics page — run once in the Supabase SQL editor
-- (production AND the demo project). Safe to re-run.
--
-- One row (id = 'default') holding:
--   data.topics    — the editable topic list (name + keywords)
--   data.overrides — manual topic choices: { "<discussion id>": "<topic key>" }
-- Until this is run, the app shows the built-in topics and editing is disabled.
-- ============================================================

begin;

create table if not exists public.topic_settings (
  id         text primary key,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.topic_settings enable row level security;

drop policy if exists "allowed users manage topic_settings" on public.topic_settings;
create policy "allowed users manage topic_settings"
  on public.topic_settings for all to authenticated
  using ((select public.is_allowed_user()))
  with check ((select public.is_allowed_user()));

revoke all on public.topic_settings from anon;

commit;
