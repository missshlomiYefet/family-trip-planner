// The server function end to end: a fake model, and the real database scripts in an in-memory Postgres.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { handle, MESSAGES } from '../supabase/functions/plan-trip/handler.js';
import { SYSTEM } from '../supabase/functions/plan-trip/prompt.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const now = new Date('2027-01-01T10:00:00Z');
const values = {
  from: 'מודיעין', destination: 'גליל', startDate: '2027-04-13', days: '1', budget: '1500',
  birthYears: '1981, 1983, 2016', activities: ['מסלולי הליכה'],
  food: { breakfast: 'מכינים מראש', lunch: 'מכינים מראש', dinner: 'אוכלים בחוץ' },
};
let db;

async function rpc(name, args) {
  const keys = Object.keys(args);
  const params = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const { rows } = await db.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, params);
  return rows[0].r;
}

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  `);
  await db.exec(read('supabase/migrations/0001_init.sql'));
  await db.exec(read('supabase/migrations/0002_planning.sql'));
  await db.exec(`insert into auth.users values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');`);
});
beforeEach(() => db.exec('delete from trips; delete from daily_usage; update accounts set plans_used = 0, plan_limit = 2;'));

function fakeClient(replies) {
  const sent = [];
  const create = async (params) => {
    sent.push(structuredClone(params));
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return { model: 'claude-sonnet-5-6', usage: { input_tokens: 1000, output_tokens: 100 }, ...reply };
  };
  return { sent, beta: { messages: { create } } };
}
const url = 'https://example.com/park';
const searched = { type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url }] };
const use = (name, input, before = []) => ({ stop_reason: 'tool_use', content: [...before, { type: 'tool_use', id: name, name, input }] });
const place = (id, extra = {}) => ({ id, name: 'פארק', category: 'attraction', priceNis: 40, per: 'person', minAge: 0, closedOn: [], driveMinutes: 90, beyondGreenLine: false, sourceUrl: url, ...extra });
const plan = (id) => ({ days: [{ date: '2027-04-13', stops: [{ placeId: id, notJoining: [], ageNote: '' }] }], overBudgetReason: '', summary: 'תוכנית' });
const call = (userId, body, client) => handle({ userId, body, rpc, client, system: SYSTEM, now });
const account = async (id) => (await db.query(`select plans_used from accounts where user_id = '${id}'`)).rows[0].plans_used;
const start = async (userId = A) => (await call(userId, { action: 'start', values })).body;
const next = (tripId, client, userId = A) => call(userId, { action: 'next', tripId }, client);

test('the function gets the same instructions as the evals', () => {
  assert.equal(SYSTEM, read('agent/prompt.md').replaceAll('\r\n', '\n'));
});

test('a plan is made in short steps, each with a progress line', async () => {
  const { tripId } = await start();
  const client = fakeClient([
    use('record_places', { places: [place('park'), place('invented', { sourceUrl: 'https://made.up' }), place('far', { beyondGreenLine: true })] }, [searched]),
    use('save_plan', plan('park')),
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'מוכן' }] },
  ]);
  for (const expected of ['planning', 'planning', 'ready']) {
    const { body } = await next(tripId, client);
    assert.equal(body.status, expected);
    assert.match(body.progress, /[א-ת]/);
    if (expected === 'ready') {
      assert.equal(body.plan.totalNis, 120);
      assert.equal(body.plan.places.park.sourceUrl, url);
    }
  }
  const refused = client.sent[1].messages.at(-1).content[0].content;
  assert.match(refused, /invented: sourceUrl/);
  assert.match(refused, /far: beyond the Green Line/);
  assert.equal(await account(A), 1);
  const { rows } = await db.query('select status, ai_calls, cost_usd from trips');
  assert.deepEqual([rows[0].status, rows[0].ai_calls, Number(rows[0].cost_usd) > 0], ['ready', 3, true]);
});

test('the browser cannot set the model or the instructions', async () => {
  const { tripId } = await start();
  const client = fakeClient([{ stop_reason: 'pause_turn', content: [] }]);
  await call(A, { action: 'next', tripId, model: 'x', system: 'y', messages: [] }, client);
  assert.equal(client.sent[0].model, 'claude-sonnet-5-6');
  assert.ok(client.sent[0].system.startsWith(SYSTEM));
});

test('a third plan is refused', async () => {
  await db.exec(`update accounts set plans_used = 2 where user_id = '${A}'`);
  assert.equal((await start()).error, 'no_plans');
});

test('at most 10 new plans a day for all users', async () => {
  await db.exec(`insert into daily_usage (day, plans_started) values ((now() at time zone 'Asia/Jerusalem')::date, 10)`);
  assert.equal((await start()).error, 'daily_limit');
  assert.equal(await account(A), 0);
});

test('one plan at a time, and at most 4 tries a day', async () => {
  await start();
  assert.equal((await start()).error, 'busy');
  await db.exec(`update trips set status = 'failed'; update accounts set plans_used = 0;`);
  for (let i = 0; i < 3; i++) { await start(); await db.exec(`update trips set status = 'failed'; update accounts set plans_used = 0;`); }
  assert.equal((await start()).error, 'too_many_tries');
});

test('a plan stops at the AI call limit and at the cost limit, and is not counted', async () => {
  for (const change of ['ai_calls = 30', 'cost_usd = 2.5']) {
    const { tripId } = await start();
    await db.exec(`update trips set ${change} where id = '${tripId}'`);
    const client = fakeClient([]);
    assert.equal((await next(tripId, client)).body.status, 'failed');
    assert.equal(client.sent.length, 0);
    assert.equal(await account(A), 0);
  }
});

test('a passing fault is retried; a lasting one is not counted', async () => {
  const { tripId } = await start();
  const client = fakeClient([Object.assign(new Error('overloaded'), { status: 529 }), Object.assign(new Error('bad'), { status: 400 })]);
  assert.equal((await next(tripId, client)).body.message, MESSAGES.retry);
  assert.equal(await account(A), 1);
  assert.equal((await next(tripId, client)).body.status, 'failed');
  assert.equal(await account(A), 0);
});

test('a user cannot run another user\'s plan', async () => {
  const { tripId } = await start();
  assert.equal((await next(tripId, fakeClient([]), B)).httpStatus, 404);
});

test('two requests cannot pay for the same step', async () => {
  const { tripId } = await start();
  await rpc('claim_step', { p_user: A, p_trip: tripId });
  assert.equal((await next(tripId, fakeClient([]))).httpStatus, 409);
});

test('signed-in users cannot call the counting functions directly', async () => {
  await db.exec('set role authenticated');
  await assert.rejects(rpc('start_trip', { p_user: A, p_request: {} }), /permission denied/);
  await db.exec('reset role');
});

test('the search tool sends no location: the API refuses Israel', async () => {
  const { tripId } = await start();
  const client = fakeClient([{ stop_reason: 'pause_turn', content: [] }]);
  await next(tripId, client);
  assert.equal(client.sent[0].tools[0].name, 'web_search');
  assert.equal(client.sent[0].tools[0].user_location, undefined);
});
