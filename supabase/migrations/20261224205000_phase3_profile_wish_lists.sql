alter table public.profiles
  add column if not exists role text null,
  add column if not exists birthday date null;

create table if not exists public.profile_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default '00000000-0000-0000-0000-000000000001',
  profile_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  kind text not null default 'custom',
  visibility text not null default 'household',
  created_at timestamptz not null default now()
);

create index if not exists profile_lists_household_profile_idx
  on public.profile_lists (household_id, profile_id);

create table if not exists public.profile_list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default '00000000-0000-0000-0000-000000000001',
  list_id uuid not null references public.profile_lists(id) on delete cascade,
  title text not null,
  notes text null,
  url text null,
  claimed_by_profile_id uuid null,
  created_at timestamptz not null default now()
);

create index if not exists profile_list_items_list_idx
  on public.profile_list_items (household_id, list_id);

grant select, insert, update, delete on table public.profile_lists to anon, authenticated;
grant select, insert, update, delete on table public.profile_list_items to anon, authenticated;
grant select, insert, update, delete on table public.profiles to anon, authenticated;
