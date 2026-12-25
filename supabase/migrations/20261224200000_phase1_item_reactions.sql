alter table public.notes
  add column if not exists author_profile_id uuid;

create table if not exists public.item_reactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  item_id uuid not null,
  profile_id uuid not null,
  emoji text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_reactions_unique_profile unique (household_id, item_id, profile_id)
);

create index if not exists item_reactions_household_item_idx
  on public.item_reactions (household_id, item_id);
