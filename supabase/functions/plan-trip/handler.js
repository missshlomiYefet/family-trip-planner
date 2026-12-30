// What the server function does with one request from the page. Tested with a fake model and a real database script.
import { step, newState, finished, SEARCH_USD } from '../../../agent/live.js';
import { readRequest } from '../../../js/request.js';
import { costUsd } from '../../../evals/cost.js';

export const MAX_AI_CALLS = 30;
export const MAX_PLAN_USD = 2.5;

export const MESSAGES = {
  no_plans: 'תכנוני הטיול החינם נגמרו.',
  daily_limit: 'הגענו למספר התכנונים להיום. נסו שוב מחר.',
  too_many_tries: 'היו יותר מדי ניסיונות היום. נסו שוב מחר.',
  busy: 'התכנון עדיין רץ. המתינו רגע.',
  not_found: 'לא מצאנו את התכנון הזה.',
  failed: 'לא הצלחנו להכין תוכנית. התכנון לא נספר, אפשר לנסות שוב.',
  retry: 'רגע, מנסים שוב...',
};

const israelDate = (now) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const answer = (httpStatus, body) => ({ httpStatus, body });
const refuse = (httpStatus, error, extra = {}) => answer(httpStatus, { error, message: MESSAGES[error], ...extra });

// body: { action: 'start', values } or { action: 'next', tripId }. userId comes from the sign-in token only.
export async function handle({ userId, body, rpc, client, system, now = new Date() }) {
  if (body?.action === 'start') {
    const { errors, request } = readRequest(body.values ?? {}, israelDate(now));
    if (errors.length) return answer(400, { error: 'invalid', message: errors.join(' ') });
    const started = await rpc('start_trip', { p_user: userId, p_request: request });
    if (started.error) return refuse(429, started.error);
    return answer(200, { tripId: started.trip_id, status: 'planning', progress: 'מתחילים לתכנן...' });
  }
  if (body?.action !== 'next' || !/^[0-9a-f-]{36}$/i.test(body.tripId ?? '')) return answer(400, { error: 'invalid', message: MESSAGES.not_found });

  const claim = await rpc('claim_step', { p_user: userId, p_trip: body.tripId });
  if (claim.error) return refuse(claim.error === 'busy' ? 409 : 404, claim.error);

  const end = (status, state, usd, plan = null) => rpc('finish_step', {
    p_user: userId, p_trip: body.tripId, p_status: status, p_state: state, p_cost: usd, p_plan: plan,
  });
  if (claim.ai_calls >= MAX_AI_CALLS || Number(claim.cost_usd) >= MAX_PLAN_USD) {
    await end('failed', claim.state, 0);
    return refuse(200, 'failed', { status: 'failed' });
  }

  const state = claim.state ? JSON.parse(claim.state) : newState(claim.request);
  let result;
  try {
    result = await step({ client, system, request: claim.request, state });
  } catch (error) {
    console.error(error);
    const temporary = !error.status || error.status === 429 || error.status >= 500;
    await end(temporary ? 'planning' : 'failed', claim.state, 0);
    return temporary ? refuse(200, 'retry', { status: 'planning' }) : refuse(200, 'failed', { status: 'failed' });
  }

  const usd = costUsd([result.usage]) + (result.usage.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD;
  const plan = result.status === 'ready' ? finished(state) : null;
  await end(result.status, JSON.stringify(state), Number(usd.toFixed(4)), plan);
  if (result.status === 'failed') return refuse(200, 'failed', { status: 'failed' });
  return answer(200, { tripId: body.tripId, status: result.status, progress: result.progress, ...(plan && { plan }) });
}
