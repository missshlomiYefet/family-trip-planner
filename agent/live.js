// The website's version of the agent: real web search, one AI call per step.
// The same instructions, plan shape and checks as agent.js. No file or Node imports.
import { checkPlan } from './checks.js';
import { object, string, SAVE_PLAN } from './tools.js';

export const MODEL = 'claude-sonnet-5-6';
export const EFFORT = 'medium';
export const SEARCH_USD = 0.01;

export const LIVE_NOTE = `
On this website there is no search_places tool. Instead:
- Search with web_search, then call record_places with the places you intend to use. Only recorded places can be in a plan.
- sourceUrl must be a link that your web search returned. Never write a link from memory.
- priceNis is null when no price was found. minAge is 0 and closedOn is empty when nothing was found.
- driveMinutes is your estimate of the one way drive from the family's home town.
- Choose only places inside the Green Line.
- Fit the sleeping, activity, food and wishes fields of the request.`;

const RECORD_PLACES = {
  name: 'record_places',
  description: 'Records places found by web search so that a plan can use them. Returns what was refused and why.',
  strict: true,
  input_schema: object({
    places: { type: 'array', items: object({
      id: string,
      name: string,
      category: { type: 'string', enum: ['sleep', 'trail', 'attraction', 'food'] },
      priceNis: { anyOf: [{ type: 'number' }, { type: 'null' }] },
      per: { type: 'string', enum: ['person', 'group'] },
      minAge: { type: 'integer' },
      closedOn: { type: 'array', items: { type: 'string', enum: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] } },
      driveMinutes: { type: 'integer' },
      beyondGreenLine: { type: 'boolean' },
      sourceUrl: string,
    }) },
  }),
};

export const LIVE_TOOLS = [
  // No user_location: web search refuses the country code IL, which fails the whole call.
  { type: 'web_search_20250305', name: 'web_search', max_uses: 3 },
  RECORD_PLACES,
  SAVE_PLAN,
];

export const newState = (request) => ({ messages: [{ role: 'user', content: JSON.stringify(request) }], places: {}, urls: [], saved: null });

function record(places, state) {
  const refused = [];
  for (const place of places) {
    if (!state.urls.includes(place.sourceUrl)) refused.push(`${place.id}: sourceUrl was not in your search results`);
    else if (place.beyondGreenLine) refused.push(`${place.id}: beyond the Green Line`);
    else state.places[place.id] = place;
  }
  return { recorded: Object.keys(state.places), refused };
}

// One AI call, then any tool it asked for. Changes state. status: planning | ready | failed.
export async function step({ client, system, request, state }) {
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    system: system + LIVE_NOTE,
    tools: LIVE_TOOLS,
    messages: state.messages,
    output_config: { effort: EFFORT },
    cache_control: { type: 'ephemeral' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  const usage = { model: response.model, ...response.usage };
  state.messages.push({ role: 'assistant', content: response.content });
  for (const block of response.content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) state.urls.push(...block.content.map((r) => r.url));
  }

  // A long search turn pauses; sending it back unchanged continues it.
  if (response.stop_reason === 'pause_turn') return { status: 'planning', progress: 'מחפשים מקומות...', usage };
  if (response.stop_reason !== 'tool_use') {
    const ready = response.stop_reason === 'end_turn' && state.saved;
    return { status: ready ? 'ready' : 'failed', progress: ready ? 'התוכנית מוכנה' : 'לא הצלחנו להכין תוכנית', usage };
  }

  const results = [];
  let progress = 'מחפשים מקומות...';
  for (const block of response.content.filter((b) => b.type === 'tool_use')) {
    let result;
    if (block.name === 'record_places') {
      result = record(block.input.places, state);
      progress = `נמצאו ${result.recorded.length} מקומות, בונים תוכנית...`;
    } else if (block.name === 'save_plan') {
      const check = checkPlan(block.input, request, Object.values(state.places));
      if (!check.problems.length) state.saved = { plan: block.input, totalNis: check.totalNis, unknownPrices: check.unknownPrices };
      result = check.problems.length ? { saved: false, problems: check.problems } : { saved: true, totalNis: check.totalNis, unknownPrices: check.unknownPrices };
      progress = check.problems.length ? 'מתקנים את התוכנית...' : 'בודקים את התוכנית...';
    } else {
      result = { error: 'unknown tool' };
    }
    results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
  }
  state.messages.push({ role: 'user', content: results });
  return { status: 'planning', progress, usage };
}

// What the page shows: the saved plan and only the places it uses.
export function finished(state) {
  const used = state.saved.plan.days.flatMap((day) => day.stops.map((stop) => stop.placeId));
  return { ...state.saved, places: Object.fromEntries(used.map((id) => [id, state.places[id]])) };
}
