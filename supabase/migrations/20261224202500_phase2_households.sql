alter table public.households
  add column if not exists name text not null default 'My Family',
  add column if not exists invite_code text,
  add column if not exists owner_profile_id uuid null,
  add column if not exists settings jsonb not null default '{}'::jsonb;

insert into public.households (id, name, invite_code)
values ('00000000-0000-0000-0000-000000000001', 'Family Hub', 'FAMILY-0001')
on conflict (id) do update
  set invite_code = coalesce(public.households.invite_code, excluded.invite_code);

create unique index if not exists households_invite_code_key
  on public.households (invite_code)
  where invite_code is not null;

alter table if exists public.push_subscriptions
  add column if not exists household_id uuid null default '00000000-0000-0000-0000-000000000001';
