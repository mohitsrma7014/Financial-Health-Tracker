-- FinPulse · Phase 4: friends, households, invite links, shared splits with approval.
-- Run in Supabase → SQL Editor. Safe to re-run.

-- ---------- profiles (name/email others connected to you can see) ----------
create table if not exists public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name       text check (char_length(name) <= 60),
  email      text check (char_length(email) <= 200),
  updated_at timestamptz not null default now()
);

-- ---------- friends (made only by accepting an invite) ----------
create table if not exists public.connections (
  a          uuid not null references auth.users (id) on delete cascade,
  b          uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

-- ---------- households ----------
create table if not exists public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members (user_id);

-- ---------- invite links ----------
create table if not exists public.invites (
  token        text primary key default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  kind         text not null check (kind in ('friend', 'household')),
  household_id uuid references public.households (id) on delete cascade,
  created_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  uses         int not null default 0
);

-- ---------- entries a member chose to share with a household ----------
create table if not exists public.shared_items (
  owner        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id           text not null check (char_length(id) <= 100),
  household_id uuid not null references public.households (id) on delete cascade,
  sheet        text not null check (sheet in ('Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events')),
  data         jsonb not null,
  updated_at   timestamptz not null default now(),
  primary key (owner, id)
);
create index if not exists shared_items_household_idx on public.shared_items (household_id);

-- ---------- a split / loan share owed by another FinPulse user ----------
create table if not exists public.split_shares (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null default auth.uid() references auth.users (id) on delete cascade, -- who is owed
  debtor       uuid not null references auth.users (id) on delete cascade,                   -- who owes
  record_id    text not null check (char_length(record_id) <= 100),                          -- owner's Receivables row
  title        text check (char_length(title) <= 200),
  kind         text,
  amount       numeric not null check (amount > 0),
  got          numeric not null default 0,
  date         date,
  due_by       date,
  status       text not null default 'open' check (status in ('open', 'claimed', 'paid')),
  claim_amount numeric,
  claim_note   text check (char_length(claim_note) <= 200),
  claimed_at   timestamptz,
  decision     text check (decision in ('approved', 'rejected')),
  decided_at   timestamptz,
  updated_at   timestamptz not null default now(),
  unique (owner, record_id),
  check (owner <> debtor)
);
create index if not exists split_shares_debtor_idx on public.split_shares (debtor);

-- ---------- helpers (security definer so policies don't recurse) ----------
create or replace function public.is_household_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from household_members where household_id = hid and user_id = auth.uid())
$$;
create or replace function public.is_connected(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid()
    or exists (select 1 from connections where a = least(auth.uid(), other) and b = greatest(auth.uid(), other))
    or exists (select 1 from household_members m1 join household_members m2 using (household_id)
               where m1.user_id = auth.uid() and m2.user_id = other)
$$;

-- ---------- row level security ----------
alter table public.profiles          enable row level security;
alter table public.connections       enable row level security;
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.invites           enable row level security;
alter table public.shared_items      enable row level security;
alter table public.split_shares      enable row level security;

drop policy if exists "profiles: see connected" on public.profiles;
drop policy if exists "profiles: insert own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: see connected" on public.profiles for select to authenticated using (public.is_connected(user_id));
create policy "profiles: insert own" on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy "profiles: update own" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "connections: mine" on public.connections;
drop policy if exists "connections: remove mine" on public.connections;
create policy "connections: mine" on public.connections for select to authenticated using (auth.uid() in (a, b));
create policy "connections: remove mine" on public.connections for delete to authenticated using (auth.uid() in (a, b));

drop policy if exists "households: members see" on public.households;
drop policy if exists "households: owner renames" on public.households;
drop policy if exists "households: owner deletes" on public.households;
create policy "households: members see" on public.households for select to authenticated using (public.is_household_member(id));
create policy "households: owner renames" on public.households for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "households: owner deletes" on public.households for delete to authenticated using (created_by = auth.uid());

drop policy if exists "members: see household" on public.household_members;
drop policy if exists "members: leave or owner removes" on public.household_members;
create policy "members: see household" on public.household_members for select to authenticated using (public.is_household_member(household_id));
create policy "members: leave or owner removes" on public.household_members for delete to authenticated using (
  (user_id = auth.uid() and role <> 'owner')
  or (user_id <> auth.uid() and exists (select 1 from public.households h where h.id = household_id and h.created_by = auth.uid()))
);

drop policy if exists "invites: mine" on public.invites;
drop policy if exists "invites: revoke mine" on public.invites;
create policy "invites: mine" on public.invites for select to authenticated using (created_by = auth.uid());
create policy "invites: revoke mine" on public.invites for delete to authenticated using (created_by = auth.uid());

drop policy if exists "shared: owner manages" on public.shared_items;
drop policy if exists "shared: household sees" on public.shared_items;
create policy "shared: owner manages" on public.shared_items for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and public.is_household_member(household_id));
create policy "shared: household sees" on public.shared_items for select to authenticated using (public.is_household_member(household_id));

drop policy if exists "splits: owner reads" on public.split_shares;
drop policy if exists "splits: debtor reads" on public.split_shares;
drop policy if exists "splits: owner deletes" on public.split_shares;
create policy "splits: owner reads" on public.split_shares for select to authenticated using (owner = auth.uid());
create policy "splits: debtor reads" on public.split_shares for select to authenticated using (debtor = auth.uid());
create policy "splits: owner deletes" on public.split_shares for delete to authenticated using (owner = auth.uid());
-- inserts / updates only through the functions below, so status rules can't be skipped

revoke all on public.profiles, public.connections, public.households, public.household_members, public.invites, public.shared_items, public.split_shares from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, delete on public.connections to authenticated;
grant select, update, delete on public.households to authenticated;
grant select, delete on public.household_members to authenticated;
grant select, delete on public.invites to authenticated;
grant select, insert, update, delete on public.shared_items to authenticated;
grant select, delete on public.split_shares to authenticated;
grant select on public.split_shares to service_role;

-- when someone leaves / is removed from a household, their shared entries stop being visible there
create or replace function public.tg_member_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from shared_items where owner = old.user_id and household_id = old.household_id;
  return old;
end $$;
drop trigger if exists member_left on public.household_members;
create trigger member_left after delete on public.household_members for each row execute function public.tg_member_left();

-- ---------- functions the app calls ----------
create or replace function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from household_members where user_id = auth.uid()) >= 5 then raise exception 'You can be in at most 5 households'; end if;
  insert into households (name, created_by) values (trim(p_name), auth.uid()) returning id into hid;
  insert into household_members (household_id, user_id, role) values (hid, auth.uid(), 'owner');
  return hid;
end $$;

create or replace function public.create_invite(p_kind text, p_household uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_kind = 'household' and not is_household_member(p_household) then raise exception 'Not a member of that household'; end if;
  if (select count(*) from invites where created_by = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many invites today. Try again tomorrow.';
  end if;
  delete from invites where created_by = auth.uid() and expires_at < now();
  insert into invites (kind, household_id, created_by) values (p_kind, case when p_kind = 'household' then p_household end, auth.uid())
  returning token into t;
  return t;
end $$;

-- what an invite link is for (shown before accepting)
create or replace function public.invite_info(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'kind', i.kind,
    'from', coalesce(nullif(p.name, ''), p.email, 'A FinPulse user'),
    'from_email', p.email,
    'household', h.name,
    'expired', i.expires_at < now(),
    'own', i.created_by = auth.uid(),
    'already', case when i.kind = 'household' then exists (select 1 from household_members m where m.household_id = i.household_id and m.user_id = auth.uid())
                    else exists (select 1 from connections c where c.a = least(auth.uid(), i.created_by) and c.b = greatest(auth.uid(), i.created_by)) end
  )
  from invites i left join profiles p on p.user_id = i.created_by left join households h on h.id = i.household_id
  where i.token = p_token
$$;

create or replace function public.accept_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i invites;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from invites where token = p_token;
  if not found then raise exception 'This invite link is not valid'; end if;
  if i.expires_at < now() then raise exception 'This invite link has expired. Ask for a new one.'; end if;
  if i.created_by = auth.uid() then raise exception 'This is your own invite link — send it to someone else.'; end if;
  insert into connections (a, b) values (least(auth.uid(), i.created_by), greatest(auth.uid(), i.created_by)) on conflict do nothing;
  if i.kind = 'household' then
    if (select count(*) from household_members where household_id = i.household_id) >= 12 then raise exception 'This household is full (12 members)'; end if;
    insert into household_members (household_id, user_id, role) values (i.household_id, auth.uid(), 'member') on conflict do nothing;
  end if;
  update invites set uses = uses + 1 where token = p_token;
  return jsonb_build_object('kind', i.kind, 'household_id', i.household_id);
end $$;

-- owner creates / updates what a linked friend owes (keeps the approval state)
create or replace function public.upsert_split_share(
  p_record_id text, p_debtor uuid, p_title text, p_kind text, p_amount numeric, p_got numeric, p_date date, p_due date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_debtor = auth.uid() or not is_connected(p_debtor) then raise exception 'You can only link friends or household members'; end if;
  delete from split_shares where owner = auth.uid() and record_id = p_record_id and debtor <> p_debtor; -- relinked to someone else
  insert into split_shares (owner, debtor, record_id, title, kind, amount, got, date, due_by, status)
  values (auth.uid(), p_debtor, p_record_id, p_title, p_kind, p_amount, coalesce(p_got, 0), p_date, p_due,
          case when coalesce(p_got, 0) >= p_amount - 0.5 then 'paid' else 'open' end)
  on conflict (owner, record_id) do update set
    title = excluded.title, kind = excluded.kind, amount = excluded.amount, got = excluded.got, date = excluded.date, due_by = excluded.due_by,
    -- a claim waiting for the owner's approval stays waiting until they decide
    status = case when split_shares.status = 'claimed' then 'claimed' when excluded.got >= excluded.amount - 0.5 then 'paid' else 'open' end,
    updated_at = now()
  returning id into sid;
  return sid;
end $$;

-- friend says "I've paid" → waits for the owner's approval
create or replace function public.claim_split_paid(p_id uuid, p_amount numeric, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s split_shares;
begin
  select * into s from split_shares where id = p_id and debtor = auth.uid();
  if not found then raise exception 'Not found'; end if;
  if s.status = 'paid' then raise exception 'This is already marked as paid'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > s.amount - s.got + 0.5 then raise exception 'Amount must be between ₹1 and what is left'; end if;
  update split_shares set status = 'claimed', claim_amount = round(p_amount, 2), claim_note = left(p_note, 200), claimed_at = now(),
    decision = null, decided_at = null, updated_at = now() where id = p_id;
end $$;

-- friend takes back their claim
create or replace function public.cancel_split_claim(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update split_shares set status = 'open', claim_amount = null, claim_note = null, claimed_at = null, updated_at = now()
  where id = p_id and debtor = auth.uid() and status = 'claimed';
end $$;

-- owner approves (money received) or rejects (not received)
create or replace function public.decide_split_claim(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update split_shares set
    decision = case when p_approve then 'approved' else 'rejected' end, decided_at = now(),
    -- the app records the received money (got) first, then calls this
    status = case when got >= amount - 0.5 then 'paid' else 'open' end,
    updated_at = now()
  where id = p_id and owner = auth.uid() and status = 'claimed';
  if not found then raise exception 'Nothing waiting for approval'; end if;
end $$;

revoke all on function public.is_household_member(uuid), public.is_connected(uuid), public.create_household(text), public.create_invite(text, uuid),
  public.invite_info(text), public.accept_invite(text), public.upsert_split_share(text, uuid, text, text, numeric, numeric, date, date),
  public.claim_split_paid(uuid, numeric, text), public.cancel_split_claim(uuid), public.decide_split_claim(uuid, boolean) from anon, public;
grant execute on function public.is_household_member(uuid), public.is_connected(uuid), public.create_household(text), public.create_invite(text, uuid),
  public.invite_info(text), public.accept_invite(text), public.upsert_split_share(text, uuid, text, text, numeric, numeric, date, date),
  public.claim_split_paid(uuid, numeric, text), public.cancel_split_claim(uuid), public.decide_split_claim(uuid, boolean) to authenticated;
