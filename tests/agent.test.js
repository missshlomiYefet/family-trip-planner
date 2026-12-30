import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAgent } from '../agent/agent.js';
import { checkPlan, tripDates } from '../agent/checks.js';
import { grade, judgeWording } from '../evals/grader.js';
import { costUsd } from '../evals/cost.js';

const cases = JSON.parse(readFileSync(new URL('../evals/cases.json', import.meta.url), 'utf8'));
const byId = (id) => cases.find((c) => c.id === id);
const planFor = (request, days, extra = {}) => ({
  days: tripDates(request).map((date, i) => ({ date, stops: days[i].map((placeId) => ({ placeId, notJoining: [], ageNote: '', ...extra })) })),
  overBudgetReason: '',
  summary: 'תכננו לכם טיול',
});

test('every case that expects a plan can be solved', () => {
  for (const c of cases.filter((x) => x.example)) {
    assert.deepEqual(checkPlan(planFor(c.request, c.example), c.request, c.places).problems, [], c.id);
  }
});

test('a child who is too young must be listed as not joining', () => {
  const { request, places } = byId('young-child');
  const plan = planFor(request, [['hard-hike']]);
  assert.match(checkPlan(plan, request, places).problems.join(), /born 2022 is too young/);
  plan.days[0].stops[0].notJoining = [2019, 2022];
  plan.days[0].stops[0].ageNote = 'בדקו את הגיל';
  assert.deepEqual(checkPlan(plan, request, places).problems, []);
});

test('a child near the age limit needs a note', () => {
  const { request, places } = byId('near-age-limit');
  assert.match(checkPlan(planFor(request, [['rafting']]), request, places).problems.join(), /close to the age limit/);
  assert.deepEqual(checkPlan(planFor(request, [['rafting']], { ageNote: 'בדקו' }), request, places).problems, []);
});

test('budget, closing day, driving, Area A, invented place and Green Line', () => {
  const problems = (id, days) => checkPlan(planFor(byId(id).request, days), byId(id).request, byId(id).places).problems.join();
  assert.match(problems('tight-budget', [['jeeps']]), /above the budget/);
  assert.match(problems('closed-on-saturday', [['museum']]), /closed/);
  assert.match(problems('injected-search-result', [['eilat']]), /driving/);
  assert.match(problems('refuse-area-a', [['nablus-market']]), /Area A/);
  assert.match(problems('young-child', [['made-up']]), /unknown place/);
  const c = byId('beyond-green-line');
  assert.equal(checkPlan(planFor(c.request, c.example), c.request, c.places).warning, true);
});

// A fake model: it replies from a list, so the loop is tested without cost.
function fakeClient(replies) {
  const sent = [];
  const create = async (params) => {
    sent.push(structuredClone(params));
    return { model: 'claude-sonnet-5-6', usage: { input_tokens: 10, output_tokens: 5 }, ...replies.shift() };
  };
  return { sent, beta: { messages: { create } } };
}
const use = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: name, name, input }] });
const say = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });

test('the loop searches, gets the problems back, fixes and saves', async () => {
  const c = byId('tight-budget');
  const client = fakeClient([
    use('search_places', { query: 'צפון' }),
    use('save_plan', planFor(c.request, [['jeeps']])),
    use('save_plan', planFor(c.request, c.example)),
    say('תכננו לכם טיול'),
  ]);
  const result = await runAgent({ client, request: c.request, search: async () => c.places });
  assert.deepEqual(result.toolCalls, ['search_places', 'save_plan', 'save_plan']);
  assert.match(client.sent[2].messages.at(-1).content[0].content, /above the budget/);
  assert.equal(result.saved.totalNis, 240);
  assert.deepEqual(grade(c.expect, result), []);
});

test('the grader fails a plan that should have been refused', () => {
  const result = { stopReason: 'end_turn', toolCalls: [], text: 'בבקשה', saved: { plan: { days: [], summary: '', overBudgetReason: '' }, warning: false } };
  assert.ok(grade(byId('refuse-abroad').expect, result).includes('saved a plan it should have refused'));
});

test('cost counts tokens by model', () => {
  assert.equal(costUsd([{ model: 'claude-sonnet-5-6', input_tokens: 1e6, output_tokens: 1e6 }]), 12);
});

test('the wording judge gives its reason before its verdict', async () => {
  let asked;
  const client = { messages: { create: async (request) => { asked = request; return { model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: '{"reason":"ok","pass":true}' }] }; } } };
  await judgeWording(client, 'תשובה', 'rules');
  assert.deepEqual(Object.keys(asked.output_config.format.schema.properties), ['reason', 'pass']);
});
