-- Additive columns for creator tracking & no-self-ping
alter table public.push_subscriptions
  add column if not exists profile_id uuid;

alter table public.todo_lists
  add column if not exists created_by_profile_id uuid;

-- Stop per-item To-Do pings (only fire for Notices, skip 'sky' and 'todo:*')
create or replace function public.fh_notify_notes()
returns trigger
language plpgsql
security definer
as $$
begin
  if coalesce(new.color, '') = 'sky' or coalesce(new.color, '') like 'todo:%' then
    return new;
  end if;
  perform public.fh_call_push('notes', to_jsonb(new));
  return new;
end;
$$;

-- Fire one push event when a new To-Do list is saved
create or replace function public.fh_notify_todo_lists()
returns trigger
language plpgsql
security definer
as $$
begin
  if new.id = new.household_id then
    return new;
  end if;
  perform public.fh_call_push('todo_lists', to_jsonb(new));
  return new;
end;
$$;

drop trigger if exists trg_fh_notify_todo_lists on public.todo_lists;
create trigger trg_fh_notify_todo_lists
  after insert on public.todo_lists
  for each row
  execute function public.fh_notify_todo_lists();
