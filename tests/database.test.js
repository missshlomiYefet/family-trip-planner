// Runs the real database script in an in-memory Postgres, with a minimal copy of what Supabase provides.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
let db;

// Run a statement the way Supabase would for this user (or for a visitor when id is null).
async function as(id, sql) {
  await db.exec(`set request.sub = '${id ?? ''}'; set role ${id ? 'authenticated' : 'anon'};`);
  try {
    return await db.query(sql);
  } finally {
    await db.exec('reset role;');
  }
}
let tripA;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));
  await db.exec(`insert into auth.users values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');`);
  tripA = (await db.query(`insert into trips (user_id, destination, nights, budget_ils)
    values ('${A}', 'גליל', 2, 4500) returning id`)).rows[0].id;
  await as(A, `insert into profiles (home_town) values ('עיר לדוגמה')`);
  await as(A, `insert into family_members (birth_year) values (1981), (2019)`);
  await as(A, `insert into trip_checks (trip_id, item_id) values ('${tripA}', 'water')`);
});

test('a new user gets one account with 2 free plans', async () => {
  const { rows } = await as(A, 'select plan_limit, plans_used from accounts');
  assert.deepEqual(rows, [{ plan_limit: 2, plans_used: 0 }]);
});

test('a user cannot see another user\'s rows', async () => {
  for (const table of ['profiles', 'family_members', 'trips', 'trip_checks']) {
    assert.equal((await as(B, `select * from ${table}`)).rows.length, 0, table);
  }
});

test('a user cannot change or delete another user\'s rows', async () => {
  await as(B, 'delete from family_members');
  await as(B, `update profiles set home_town = 'x'`);
  assert.equal((await as(A, 'select * from family_members')).rows.length, 2);
  assert.equal((await as(A, 'select home_town from profiles')).rows[0].home_town, 'עיר לדוגמה');
  await assert.rejects(as(B, `insert into family_members (user_id, birth_year) values ('${A}', 2000)`));
  await assert.rejects(as(B, `insert into trip_checks (trip_id, item_id) values ('${tripA}', 'hat')`));
});

test('a user cannot change plan counts, trips or consents', async () => {
  await assert.rejects(as(A, 'update accounts set plans_used = 0'), /permission denied/);
  await assert.rejects(as(A, 'update accounts set plan_limit = 99'), /permission denied/);
  await assert.rejects(as(A, 'update trips set changes_used = 0'), /permission denied/);
  await assert.rejects(as(A, `insert into consents (user_id, warning_version) values ('${A}', '1')`), /permission denied/);
});

test('server-only tables and visitors are locked out', async () => {
  for (const table of ['trip_runs', 'daily_usage', 'place_cache']) {
    await assert.rejects(as(A, `select * from ${table}`), /permission denied/, table);
  }
  for (const table of ['accounts', 'profiles', 'family_members', 'trips', 'trip_checks']) {
    await assert.rejects(as(null, `select * from ${table}`), /permission denied/, table);
  }
  await assert.rejects(as(null, 'select delete_my_data()'), /permission denied/);
});

test('delete my data removes family and trips but keeps the account', async () => {
  await as(B, 'select delete_my_data()');
  assert.equal((await as(A, 'select * from trips')).rows.length, 1);
  await as(A, 'select delete_my_data()');
  for (const table of ['profiles', 'family_members', 'trips', 'trip_checks']) {
    assert.equal((await as(A, `select * from ${table}`)).rows.length, 0, table);
  }
  assert.equal((await as(A, 'select * from accounts')).rows.length, 1);
});
