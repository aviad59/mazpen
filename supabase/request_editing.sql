-- ============================================================
-- Let requesters edit their own request from the public form.
-- Run once in the Supabase SQL editor (after security_hardening.sql).
-- Safe to re-run. Single transaction.
--
-- The public form creates each request with a random edit_token and keeps
-- it in the requester's browser. Anon still has no select/update on the
-- table: it can only read/update a request through the two functions below,
-- and only when it presents that request's token. Updates are allowed only
-- while the request is still pending.
-- ============================================================

begin;

alter table public.discussion_requests add column if not exists edit_token text;

-- Read one request by id + token (for the "my requests" list / edit form).
create or replace function public.get_request_for_edit(p_id text, p_token text)
returns table (
  id text,
  title text,
  requester_name text,
  notes text,
  participant_ids text[],
  extra_participants text[],
  duration_minutes integer,
  status text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.title, r.requester_name, r.notes, r.participant_ids,
         r.extra_participants, r.duration_minutes, r.status, r.created_at, r.updated_at
  from public.discussion_requests r
  where r.id = p_id
    and r.edit_token is not null
    and char_length(p_token) >= 20
    and r.edit_token = p_token;
$$;

-- Update a pending request by id + token, with the same limits as anon insert.
create or replace function public.update_request_by_token(
  p_id text,
  p_token text,
  p_title text,
  p_requester_name text,
  p_notes text,
  p_participant_ids text[],
  p_extra_participants text[],
  p_duration_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(coalesce(p_title, '')) not between 1 and 300
     or char_length(coalesce(p_requester_name, '')) not between 1 and 200
     or coalesce(char_length(p_notes), 0) > 10000
     or coalesce(array_length(p_participant_ids, 1), 0) > 200
     or coalesce(array_length(p_extra_participants, 1), 0) > 50
     or coalesce(char_length(array_to_string(p_extra_participants, '')), 0) > 5000
     or (p_duration_minutes is not null and p_duration_minutes not between 1 and 480)
  then
    raise exception 'invalid request fields' using errcode = '22023';
  end if;

  update public.discussion_requests r
  set title              = p_title,
      requester_name     = p_requester_name,
      notes              = p_notes,
      participant_ids    = coalesce(p_participant_ids, array[]::text[]),
      extra_participants = coalesce(p_extra_participants, array[]::text[]),
      duration_minutes   = p_duration_minutes,
      -- Keep רשות / לא מעכב marks only for participants still on the request.
      optional_participant_ids = case when r.optional_participant_ids is null then null else
        array(select x from unnest(r.optional_participant_ids) x where x = any(coalesce(p_participant_ids, array[]::text[]))) end,
      non_blocking_participant_ids = case when r.non_blocking_participant_ids is null then null else
        array(select x from unnest(r.non_blocking_participant_ids) x where x = any(coalesce(p_participant_ids, array[]::text[]))) end,
      updated_at         = now()
  where r.id = p_id
    and r.edit_token is not null
    and char_length(p_token) >= 20
    and r.edit_token = p_token
    and r.status = 'pending';

  if not found then
    raise exception 'request not editable' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.get_request_for_edit(text, text) from public;
revoke all on function public.update_request_by_token(text, text, text, text, text, text[], text[], integer) from public;
grant execute on function public.get_request_for_edit(text, text) to anon, authenticated;
grant execute on function public.update_request_by_token(text, text, text, text, text, text[], text[], integer) to anon, authenticated;

commit;
