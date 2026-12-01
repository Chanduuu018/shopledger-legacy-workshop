create table public.queue (
  id integer primary key check (id = 1),
  count integer not null check (count between 0 and 999),
  status text not null check (status in ('open', 'break', 'closed')),
  updated_at timestamptz not null default clock_timestamp()
);

insert into public.queue (id, count, status) values (1, 8, 'open');

alter table public.queue enable row level security;
revoke all on public.queue from public, anon, authenticated;
grant select on public.queue to anon, authenticated;
create policy "read queue" on public.queue for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.queue;

create function public.update_queue(operation text, amount integer, new_status text)
returns public.queue
language plpgsql
security definer
set search_path = ''
as $$
declare result public.queue;
begin
  if (auth.jwt()->'app_metadata'->>'queue_staff') is distinct from 'true' then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if not coalesce(
    (operation = 'delta' and amount in (-1, 1)) or
    (operation = 'set' and amount between 0 and 999) or
    (operation = 'status' and new_status in ('open', 'break', 'closed')), false
  ) then
    raise exception 'Invalid queue change' using errcode = '22023';
  end if;
  update public.queue
    set count = case operation
      when 'delta' then greatest(0, least(999, count + amount))
      when 'set' then amount else count end,
      status = case when operation = 'status' then new_status else status end,
      updated_at = clock_timestamp()
    where id = 1 returning * into strict result;
  return result;
end;
$$;

revoke execute on function public.update_queue(text, integer, text) from public, anon, authenticated;
grant execute on function public.update_queue(text, integer, text) to authenticated;
