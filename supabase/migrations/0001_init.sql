-- Database for the family trip planner (issue 4). See architecture.md section 4.
-- Run once, in the Supabase SQL Editor.
begin;

create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  plan_limit int not null default 2 check (plan_limit >= 0),
  plans_used int not null default 0 check (plans_used >= 0),
  created_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key default auth.uid() references public.accounts (user_id) on delete cascade,
  home_town text,
  kosher text,
  preferences jsonb not null default '{}',
  onboarding_done boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.accounts (user_id) on delete cascade,
  birth_year int not null check (birth_year between 1900 and 2100)
);
create index on public.family_members (user_id);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  destination text not null,
  start_date date,
  nights int not null check (nights between 0 and 4),
  budget_ils int not null check (budget_ils > 0),
  request jsonb not null default '{}',
  plan jsonb,
  status text not null default 'planning' check (status in ('planning', 'ready', 'failed')),
  changes_used int not null default 0,
  ai_calls int not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now()
);
create index on public.trips (user_id);

create table public.trip_runs (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  messages jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table public.trip_checks (
  trip_id uuid not null references public.trips (id) on delete cascade,
  item_id text not null,
  user_id uuid not null default auth.uid() references public.accounts (user_id) on delete cascade,
  checked_at timestamptz not null default now(),
  primary key (trip_id, item_id)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  trip_id uuid references public.trips (id) on delete set null,
  warning_version text not null,
  accepted_at timestamptz not null default now()
);

create table public.daily_usage (
  day date primary key,
  plans_started int not null default 0,
  cost_usd numeric(10, 4) not null default 0
);

create table public.place_cache (
  query text primary key,
  result jsonb not null,
  fetched_at timestamptz not null default now()
);

-- Permissions: start from nothing, then grant what each role needs.
alter table public.accounts enable row level security;
alter table public.profiles enable row level security;
alter table public.family_members enable row level security;
alter table public.trips enable row level security;
alter table public.trip_runs enable row level security;
alter table public.trip_checks enable row level security;
alter table public.consents enable row level security;
alter table public.daily_usage enable row level security;
alter table public.place_cache enable row level security;

revoke all on public.accounts, public.profiles, public.family_members, public.trips, public.trip_runs,
  public.trip_checks, public.consents, public.daily_usage, public.place_cache from anon, authenticated;

grant all on public.accounts, public.profiles, public.family_members, public.trips, public.trip_runs,
  public.trip_checks, public.consents, public.daily_usage, public.place_cache to service_role;

grant select on public.accounts, public.trips, public.consents to authenticated;
grant select, insert, update, delete on public.profiles, public.family_members, public.trip_checks to authenticated;

create policy own_select on public.accounts for select to authenticated using (user_id = auth.uid());
create policy own_select on public.trips for select to authenticated using (user_id = auth.uid());
create policy own_select on public.consents for select to authenticated using (user_id = auth.uid());
create policy own_all on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_all on public.family_members for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_all on public.trip_checks for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
  );

-- "מחיקת הנתונים שלי": removes family details and trips. The account row stays.
create function public.delete_my_data() returns void
language sql security definer set search_path = '' as $$
  delete from public.trips where user_id = auth.uid();
  delete from public.family_members where user_id = auth.uid();
  delete from public.profiles where user_id = auth.uid();
$$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- A new sign-in creates the account row once.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (user_id, email) values (new.id, new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Anyone who signed in before this script ran.
insert into public.accounts (user_id, email)
select id, email from auth.users where email is not null
on conflict (user_id) do nothing;

commit;
