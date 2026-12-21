-- FinPulse · Phase 3: reminders even when the app is closed. Run in Supabase → SQL Editor. Safe to re-run.

-- 1) Devices that switched reminders on (one row per browser / installed app)
create table if not exists public.push_subscriptions (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint     text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh       text not null check (char_length(p256dh) <= 200),
  auth         text not null check (char_length(auth) <= 100),
  device       text check (char_length(device) <= 200),
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;
drop policy if exists "own devices: select" on public.push_subscriptions;
drop policy if exists "own devices: insert" on public.push_subscriptions;
drop policy if exists "own devices: update" on public.push_subscriptions;
drop policy if exists "own devices: delete" on public.push_subscriptions;
create policy "own devices: select" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "own devices: insert" on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
create policy "own devices: update" on public.push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own devices: delete" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
-- the reminder function runs as service_role: it reads dues and updates / removes expired devices
grant usage on schema public to service_role;
grant select on public.records to service_role;
grant select, update, delete on public.push_subscriptions to service_role;

-- 2) Run the reminder function every morning at 9:00 AM India time (03:30 UTC)
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  perform cron.unschedule('finpulse-daily-reminders');
exception when others then null; end $$;

select cron.schedule(
  'finpulse-daily-reminders',
  '30 3 * * *',
  $job$
  select net.http_post(
    url     := 'https://dbseikqodnstbmfrzcno.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'PASTE_CRON_SECRET_HERE'),
    body    := '{}'::jsonb
  );
  $job$
);
