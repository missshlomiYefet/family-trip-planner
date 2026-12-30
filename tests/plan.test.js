import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTrip, describePlan, GIVE_UP } from '../js/plan.js';

function fakeCall(replies) {
  const sent = [];
  const call = async (body) => (sent.push(body), replies.shift() ?? { error: 'busy' });
  return { sent, call };
}
const noWait = async () => {};

test('the page asks for steps until the plan is ready, showing each progress line', async () => {
  const { sent, call } = fakeCall([
    { tripId: 't', status: 'planning', progress: 'א' },
    { status: 'planning', progress: 'ב' },
    { error: 'retry', status: 'planning', message: 'ג' },
    { status: 'ready', plan: {} },
  ]);
  const lines = [];
  const reply = await planTrip(call, { from: 'x' }, (line) => lines.push(line), noWait);
  assert.equal(reply.status, 'ready');
  assert.deepEqual(lines, ['א', 'ב', 'ג']);
  assert.deepEqual(sent.map((b) => b.action), ['start', 'next', 'next', 'next']);
});

test('a refusal is returned at once, and a lasting fault ends', async () => {
  const refused = fakeCall([{ error: 'no_plans' }]);
  assert.equal((await planTrip(refused.call, {}, () => {}, noWait)).error, 'no_plans');
  assert.equal(refused.sent.length, 1);

  const stuck = fakeCall([{ tripId: 't', progress: 'א' }]);
  assert.equal((await planTrip(stuck.call, {}, () => {}, noWait)).message, GIVE_UP);
  assert.equal(stuck.sent.length, 14);
});

test('a plan is worded in Hebrew, and missing prices and age limits are said', () => {
  const view = describePlan({
    totalNis: 120, unknownPrices: ['b'],
    plan: {
      summary: 'טיול', overBudgetReason: '',
      days: [{ date: '2027-04-13', stops: [{ placeId: 'a', notJoining: [], ageNote: 'בדקו גיל' }, { placeId: 'b', notJoining: [2016], ageNote: '' }] }],
    },
    places: {
      a: { name: 'פארק', category: 'attraction', priceNis: 40, per: 'person', minAge: 8, driveMinutes: 90, sourceUrl: 'https://example.com' },
      b: { name: 'מסלול', category: 'trail', priceNis: null, per: 'group', minAge: 0, driveMinutes: 60, sourceUrl: 'javascript:alert(1)' },
    },
  }, 1500);
  const [first, second] = view.days[0].stops;
  assert.equal(view.days[0].title, 'יום 1 · 13.4');
  assert.match(view.total, /₪120.*₪1500/);
  assert.match(view.notes[0], /מקום אחד שלא נמצא לו מחיר/);
  assert.match(first.details, /₪40 לאדם · מגיל 8/);
  assert.deepEqual(first.warnings, ['בדקו גיל']);
  assert.match(second.details, /מחיר לא נמצא, יש לבדוק/);
  assert.deepEqual(second.warnings, ['לא משתתפים: ילידי 2016']);
  assert.equal(second.url, null);
});
