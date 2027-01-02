-- Yearly editions of the same event are grouped in a series. An event without
-- a row here stands on its own, as every event did before this migration.
--
-- Membership lives in its own table instead of a column on events: event
-- owners may update their own event rows, and must not be able to attach an
-- event to an arbitrary series that way. Clients can only read these tables;
-- every write goes through the functions below.

create table public.event_series_members (
  event_id uuid primary key references public.events(id) on delete cascade,
  series_id uuid not null,
  created_at timestamptz not null default now()
);

create index event_series_members_series_id_idx
  on public.event_series_members (series_id);

alter table public.event_series_members enable row level security;

create policy "Event series are publicly readable"
  on public.event_series_members
  for select
  to anon, authenticated
  using (true);

revoke all on public.event_series_members from public, anon, authenticated;
grant select on public.event_series_members to anon, authenticated;

-- Pairs of events an event manager decided are not editions of each other,
-- so the suggestion does not come back on another device.
create table public.event_edition_dismissals (
  event_id uuid not null references public.events(id) on delete cascade,
  other_event_id uuid not null references public.events(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, other_event_id),
  constraint event_edition_dismissals_ordered check (event_id < other_event_id)
);

create index event_edition_dismissals_other_event_id_idx
  on public.event_edition_dismissals (other_event_id);

alter table public.event_edition_dismissals enable row level security;

create policy "Event managers can read edition dismissals"
  on public.event_edition_dismissals
  for select
  to authenticated
  using (public.has_role('admin') or public.has_role('event_manager'));

revoke all on public.event_edition_dismissals from public, anon, authenticated;
grant select on public.event_edition_dismissals to authenticated;

create schema if not exists private;

create or replace function private.require_event_manager()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('admin') or public.has_role('event_manager')) then
    raise exception using errcode = '42501', message = 'event_series_requires_manager';
  end if;
end;
$$;

revoke all on function private.require_event_manager()
  from public, anon, authenticated;

-- Any signed-in user can add the next edition of an existing event. The new
-- event is theirs, exactly as with create_event_with_distances; only the link
-- to the source event's series is made with elevated rights.
create or replace function public.create_event_edition(
  p_source_event_id uuid,
  p_name text,
  p_event_date date,
  p_province_id integer,
  p_location text,
  p_event_url text,
  p_registration_url text,
  p_registration_opens date,
  p_registration_deadline date,
  p_distances jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_series_id uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'event_edition_requires_user';
  end if;

  -- Locking the source makes two editions added at once join one series.
  perform 1 from public.events where id = p_source_event_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'event_edition_source_not_found';
  end if;

  v_event_id := public.create_event_with_distances(
    p_name,
    p_event_date,
    p_province_id,
    p_location,
    p_event_url,
    p_registration_url,
    p_registration_opens,
    p_registration_deadline,
    p_distances
  );

  select series_id into v_series_id
  from public.event_series_members
  where event_id = p_source_event_id;

  if v_series_id is null then
    v_series_id := gen_random_uuid();
    insert into public.event_series_members (event_id, series_id)
    values (p_source_event_id, v_series_id);
  end if;

  insert into public.event_series_members (event_id, series_id)
  values (v_event_id, v_series_id);

  return v_event_id;
end;
$$;

-- Puts existing events in one series, merging the series they were already in.
create or replace function public.link_events(p_event_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_ids uuid[];
  v_series_id uuid;
begin
  perform private.require_event_manager();

  select array_agg(id) into v_event_ids
  from public.events
  where id = any(p_event_ids);

  if coalesce(cardinality(v_event_ids), 0) < 2 then
    raise exception using errcode = '22023', message = 'event_series_requires_two_events';
  end if;

  select series_id into v_series_id
  from public.event_series_members
  where event_id = any(v_event_ids)
  order by created_at, series_id
  limit 1;

  if v_series_id is null then
    v_series_id := gen_random_uuid();
  end if;

  update public.event_series_members
  set series_id = v_series_id
  where series_id <> v_series_id
    and series_id in (
      select series_id
      from public.event_series_members
      where event_id = any(v_event_ids)
    );

  insert into public.event_series_members (event_id, series_id)
  select unnest(v_event_ids), v_series_id
  on conflict (event_id) do nothing;

  return v_series_id;
end;
$$;

-- Takes one event out of its series. A series of one is no series.
create or replace function public.unlink_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series_id uuid;
begin
  perform private.require_event_manager();

  delete from public.event_series_members
  where event_id = p_event_id
  returning series_id into v_series_id;

  if v_series_id is not null and (
    select count(*) from public.event_series_members where series_id = v_series_id
  ) < 2 then
    delete from public.event_series_members where series_id = v_series_id;
  end if;
end;
$$;

-- Remembers that none of the first events is an edition of any of the others.
create or replace function public.dismiss_event_edition_suggestion(
  p_event_ids uuid[],
  p_other_event_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_event_manager();

  insert into public.event_edition_dismissals (event_id, other_event_id)
  select distinct least(a.id, b.id), greatest(a.id, b.id)
  from public.events as a
  join public.events as b on a.id <> b.id
  where a.id = any(p_event_ids)
    and b.id = any(p_other_event_ids)
  on conflict do nothing;
end;
$$;

revoke all on function public.create_event_edition(
  uuid, text, date, integer, text, text, text, date, date, jsonb
) from public, anon;
revoke all on function public.link_events(uuid[]) from public, anon;
revoke all on function public.unlink_event(uuid) from public, anon;
revoke all on function public.dismiss_event_edition_suggestion(uuid[], uuid[])
  from public, anon;

grant execute on function public.create_event_edition(
  uuid, text, date, integer, text, text, text, date, date, jsonb
) to authenticated;
grant execute on function public.link_events(uuid[]) to authenticated;
grant execute on function public.unlink_event(uuid) to authenticated;
grant execute on function public.dismiss_event_edition_suggestion(uuid[], uuid[])
  to authenticated;
