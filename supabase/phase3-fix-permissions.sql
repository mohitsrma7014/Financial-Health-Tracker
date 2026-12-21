-- FinPulse: let the reminder service (service_role) read dues and manage devices. Safe to re-run.
grant usage on schema public to service_role;
grant select on public.records to service_role;
grant select, update, delete on public.push_subscriptions to service_role;
