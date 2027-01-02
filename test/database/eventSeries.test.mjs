import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const runner = '00000000-0000-4000-8000-000000000001';
const manager = '00000000-0000-4000-8000-000000000002';
const edition2025 = '00000000-0000-4000-8000-000000000011';
const edition2026 = '00000000-0000-4000-8000-000000000012';
const otherEvent = '00000000-0000-4000-8000-000000000013';
const thirdEvent = '00000000-0000-4000-8000-000000000014';
const missingEvent = '00000000-0000-4000-8000-000000000099';
let db;

// A minimal stand-in for the events schema the migration builds on.
async function createBaseline() {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;

    create table public.profile_roles (profile_id uuid not null, role text not null);
    create function public.has_role(role_name text) returns boolean
    language sql stable security definer set search_path = '' as $$
      select exists (
        select 1 from public.profile_roles
        where profile_id = auth.uid() and role = role_name
      );
    $$;

    create table public.events (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      event_date date not null,
      created_by uuid not null
    );
    alter table public.events enable row level security;
    create policy "Events are publicly readable" on public.events
      for select to anon, authenticated using (true);
    create policy "Authenticated users can insert own events" on public.events
      for insert to authenticated with check (created_by = auth.uid());
    create policy "Owners can update events" on public.events
      for update to authenticated using (created_by = auth.uid());
    grant select on public.events to anon, authenticated;
    grant insert, update, delete on public.events to authenticated;

    create function public.create_event_with_distances(
      p_name text, p_event_date date, p_province_id integer, p_location text,
      p_event_url text, p_registration_url text, p_registration_opens date,
      p_registration_deadline date, p_distances jsonb
    ) returns uuid language plpgsql set search_path = public as $$
    declare v_event_id uuid;
    begin
      insert into public.events (name, event_date, created_by)
      values (p_name, p_event_date, auth.uid())
      returning id into v_event_id;
      return v_event_id;
    end;
    $$;
  `);
  await db.query(`insert into public.profile_roles values ($1, 'event_manager')`, [manager]);
  await db.query(
    `insert into public.events (id, name, event_date, created_by) values
      ($1, 'Voorbeeldloop 2025', '2025-04-06', $5),
      ($2, 'Voorbeeldloop 2026', '2026-04-05', $5),
      ($3, 'Andere Loop', '2026-06-01', $5),
      ($4, 'Derde Loop', '2026-09-01', $5)`,
    [edition2025, edition2026, otherEvent, thirdEvent, runner],
  );
}

before(async () => {
  db = new PGlite();
  await createBaseline();
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20270102120000_event_series.sql', import.meta.url),
      'utf8',
    ),
  );
});

beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('rollback'); });
after(async () => { await db.close(); });

async function actAs(id) {
  await db.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
  await db.exec('set local role authenticated');
}

async function actAsAnon() {
  await db.query("select set_config('request.jwt.claim.sub', '', true)");
  await db.exec('set local role anon');
}

async function rejects(sql, params, pattern) {
  await db.exec('savepoint attempt');
  await assert.rejects(db.query(sql, params), pattern);
  await db.exec('rollback to savepoint attempt');
}

async function seriesOf(...eventIds) {
  const { rows } = await db.query(
    'select event_id, series_id from public.event_series_members where event_id = any($1)',
    [eventIds],
  );
  const byEvent = new Map(rows.map((row) => [row.event_id, row.series_id]));
  return eventIds.map((id) => byEvent.get(id) ?? null);
}

const createEdition = `select public.create_event_edition(
  $1, 'Voorbeeldloop 2027', '2027-04-04', 1, null, null, null, null, null, '[]'::jsonb
) as id`;

test('a signed-in user adds a new edition that joins the source series', async () => {
  await actAs(runner);
  const { id } = (await db.query(createEdition, [edition2026])).rows[0];

  const event = (await db.query('select created_by from public.events where id = $1', [id])).rows[0];
  assert.equal(event.created_by, runner);

  const [source, created, unrelated] = await seriesOf(edition2026, id, edition2025);
  assert.ok(source);
  assert.equal(created, source);
  assert.equal(unrelated, null);
});

test('a second new edition reuses the existing series', async () => {
  await actAs(runner);
  const first = (await db.query(createEdition, [edition2026])).rows[0].id;
  const second = (await db.query(createEdition, [first])).rows[0].id;

  const [a, b, c] = await seriesOf(edition2026, first, second);
  assert.equal(a, b);
  assert.equal(b, c);
});

test('a new edition needs a signed-in user and an existing source event', async () => {
  await actAs(runner);
  await rejects(createEdition, [missingEvent], /event_edition_source_not_found/);

  await db.exec('reset role');
  await actAsAnon();
  await rejects(createEdition, [edition2026], /permission denied/);
});

test('clients cannot write series membership or dismissals directly', async () => {
  await actAs(runner);
  await rejects(
    'insert into public.event_series_members (event_id, series_id) values ($1, gen_random_uuid())',
    [otherEvent],
    /permission denied/,
  );
  await rejects('update public.event_series_members set series_id = gen_random_uuid()', [], /permission denied/);
  await rejects('delete from public.event_series_members', [], /permission denied/);
  await rejects(
    'insert into public.event_edition_dismissals (event_id, other_event_id) values ($1, $2)',
    [edition2025, edition2026],
    /permission denied/,
  );
});

test('only event managers link, unlink and dismiss', async () => {
  await actAs(runner);
  await rejects('select public.link_events($1)', [[edition2025, edition2026]], /event_series_requires_manager/);
  await rejects('select public.unlink_event($1)', [edition2025], /event_series_requires_manager/);
  await rejects(
    'select public.dismiss_event_edition_suggestion($1, $2)',
    [[edition2025], [otherEvent]],
    /event_series_requires_manager/,
  );

  await db.exec('reset role');
  await actAsAnon();
  await rejects('select public.link_events($1)', [[edition2025, edition2026]], /permission denied/);
});

test('linking merges existing series and needs two existing events', async () => {
  await actAs(manager);
  await db.query('select public.link_events($1)', [[edition2025, edition2026]]);
  await db.query('select public.link_events($1)', [[otherEvent, thirdEvent]]);
  let [a, b, c, d] = await seriesOf(edition2025, edition2026, otherEvent, thirdEvent);
  assert.equal(a, b);
  assert.equal(c, d);
  assert.notEqual(a, c);

  await db.query('select public.link_events($1)', [[edition2026, otherEvent]]);
  [a, b, c, d] = await seriesOf(edition2025, edition2026, otherEvent, thirdEvent);
  assert.deepEqual([b, c, d], [a, a, a]);

  await rejects('select public.link_events($1)', [[edition2025, missingEvent]], /event_series_requires_two_events/);
  await rejects('select public.link_events($1)', [[edition2025, edition2025]], /event_series_requires_two_events/);
});

test('unlinking removes one event and dissolves a series of one', async () => {
  await actAs(manager);
  await db.query('select public.link_events($1)', [[edition2025, edition2026, otherEvent]]);

  await db.query('select public.unlink_event($1)', [otherEvent]);
  let [a, b, c] = await seriesOf(edition2025, edition2026, otherEvent);
  assert.ok(a);
  assert.equal(a, b);
  assert.equal(c, null);

  await db.query('select public.unlink_event($1)', [edition2026]);
  [a, b] = await seriesOf(edition2025, edition2026);
  assert.deepEqual([a, b], [null, null]);
});

test('dismissals are stored once per pair and only readable by event managers', async () => {
  await actAs(manager);
  await db.query('select public.dismiss_event_edition_suggestion($1, $2)', [[edition2026, edition2025], [otherEvent]]);
  await db.query('select public.dismiss_event_edition_suggestion($1, $2)', [[otherEvent], [edition2025]]);

  const { rows } = await db.query(
    'select event_id, other_event_id from public.event_edition_dismissals order by event_id',
  );
  assert.deepEqual(rows, [
    { event_id: edition2025, other_event_id: otherEvent },
    { event_id: edition2026, other_event_id: otherEvent },
  ]);

  await db.exec('reset role');
  await actAs(runner);
  assert.equal((await db.query('select * from public.event_edition_dismissals')).rows.length, 0);
});

test('series membership is publicly readable and follows event deletion', async () => {
  await actAs(manager);
  await db.query('select public.link_events($1)', [[edition2025, edition2026]]);
  await db.exec('reset role');
  await db.query('delete from public.events where id = $1', [edition2025]);

  await actAsAnon();
  const { rows } = await db.query('select event_id from public.event_series_members');
  assert.deepEqual(rows, [{ event_id: edition2026 }]);
});
