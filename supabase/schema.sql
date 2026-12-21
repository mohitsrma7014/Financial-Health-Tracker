-- FinPulse · Supabase schema (run once in Supabase → SQL Editor → New query → Run)
-- Safe to re-run: every statement is idempotent.
--
-- Design: every record (an income, an expense, a loan, a paid tick, a split share, …) is one row,
-- tagged with its owner (user_id) and its type (sheet). The record's fields live in `data` (JSON),
-- so new app features never need a database migration.
-- Row Level Security guarantees each signed-in user can only ever see and change their own rows.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  sheet      text        not null check (sheet ~ '^[A-Za-z][A-Za-z0-9]{0,30}$'),
  id         text        not null check (char_length(id) between 1 and 120),
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, sheet, id)
);

create index if not exists records_user_sheet_idx on public.records (user_id, sheet);

-- keep updated_at fresh on every change
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.touch_updated_at();

-- Row Level Security: only the owner can read or write a row
alter table public.records enable row level security;
alter table public.records force row level security;

drop policy if exists "own rows: select" on public.records;
drop policy if exists "own rows: insert" on public.records;
drop policy if exists "own rows: update" on public.records;
drop policy if exists "own rows: delete" on public.records;

create policy "own rows: select" on public.records for select to authenticated using (user_id = auth.uid());
create policy "own rows: insert" on public.records for insert to authenticated with check (user_id = auth.uid());
create policy "own rows: update" on public.records for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows: delete" on public.records for delete to authenticated using (user_id = auth.uid());

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

-- Replace ALL of the signed-in user's data in one transaction (restore backup / import "replace").
-- payload = { "Incomes": [ {id, ...}, ... ], "Expenses": [...], ... }
create or replace function public.replace_all(payload jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  n integer;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.records where user_id = auth.uid();
  insert into public.records (user_id, sheet, id, data)
  select auth.uid(), s.key, coalesce(r.value->>'id', gen_random_uuid()::text), r.value
  from jsonb_each(coalesce(payload, '{}'::jsonb)) s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) r
  where s.key ~ '^[A-Za-z][A-Za-z0-9]{0,30}$';
  get diagnostics n = row_count;
  return n;
end $$;

-- Delete everything the signed-in user has stored
create or replace function public.delete_my_data() returns integer
language plpgsql security invoker set search_path = public as $$
declare
  n integer;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.records where user_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.replace_all(jsonb) from anon, public;
revoke all on function public.delete_my_data() from anon, public;
grant execute on function public.replace_all(jsonb) to authenticated;
grant execute on function public.delete_my_data() to authenticated;
