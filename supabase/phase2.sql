-- FinPulse · Phase 2 (run once in Supabase → SQL Editor → New query → Run). Safe to re-run.

-- 1) Delete my account: removes the login; every row it owns goes with it (records.user_id … on delete cascade)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from anon, public;
grant execute on function public.delete_my_account() to authenticated;

-- 2) Private crash log. Signed-in users can only ADD their own error reports; nobody can read them through the app.
--    You can read them in Table Editor → app_errors.
create table if not exists public.app_errors (
  id          bigint generated always as identity primary key,
  user_id     uuid default auth.uid() references auth.users (id) on delete cascade,
  message     text not null check (char_length(message) <= 1000),
  stack       text check (char_length(stack) <= 4000),
  url         text check (char_length(url) <= 500),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
alter table public.app_errors enable row level security;
drop policy if exists "add own error reports" on public.app_errors;
create policy "add own error reports" on public.app_errors for insert to authenticated with check (user_id = auth.uid());
revoke all on public.app_errors from anon, authenticated;
grant insert on public.app_errors to authenticated;
