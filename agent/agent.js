// The trip agent: the model picks a tool, the code runs it, until the model answers.
import { readFileSync } from 'node:fs';
import { checkPlan } from './checks.js';

export const MODEL = 'claude-sonnet-5-6';
export const EFFORT = 'medium';
export const SYSTEM = readFileSync(new URL('prompt.md', import.meta.url), 'utf8');
const MAX_CALLS = 8;

const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const string = { type: 'string' };
export const TOOLS = [
  {
    name: 'search_places',
    description: 'Lists places to sleep, visit and eat for this trip, with price, minimum age, closed days and driving minutes from home.',
    strict: true,
    input_schema: object({ query: string }),
  },
  {
    name: 'save_plan',
    description: 'Checks the plan and saves it. Returns the problems to fix when it fails a check.',
    strict: true,
    input_schema: object({
      days: { type: 'array', items: object({
        date: string,
        stops: { type: 'array', items: object({ placeId: string, notJoining: { type: 'array', items: { type: 'integer' } }, ageNote: string }) },
      }) },
      overBudgetReason: string,
      summary: string,
    }),
  },
];

// search(query) returns places: saved results in the evals, live search in the app.
export async function runAgent({ client, request, search }) {
  const messages = [{ role: 'user', content: JSON.stringify(request) }];
  const seen = new Map();
  const toolCalls = [];
  const usage = [];
  let saved = null;
  let text = '';

  for (let call = 0; call < MAX_CALLS; call++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      system: SYSTEM,
      tools: TOOLS,
      messages,
      output_config: { effort: EFFORT },
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    usage.push({ model: response.model, ...response.usage });
    const said = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    if (said) text = said;
    if (response.stop_reason !== 'tool_use') return { saved, text, toolCalls, usage, stopReason: response.stop_reason };

    messages.push({ role: 'assistant', content: response.content });
    const results = [];
    for (const block of response.content.filter((b) => b.type === 'tool_use')) {
      toolCalls.push(block.name);
      let result;
      if (block.name === 'search_places') {
        const places = await search(block.input.query);
        for (const place of places) seen.set(place.id, place);
        result = places;
      } else {
        const check = checkPlan(block.input, request, [...seen.values()]);
        if (!check.problems.length) saved = { plan: block.input, ...check };
        result = check.problems.length ? { saved: false, problems: check.problems }
          : { saved: true, totalNis: check.totalNis, warning: check.warning, unknownPrices: check.unknownPrices };
      }
      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
    }
    messages.push({ role: 'user', content: results });
  }
  return { saved, text, toolCalls, usage, stopReason: 'too_many_calls' };
}
