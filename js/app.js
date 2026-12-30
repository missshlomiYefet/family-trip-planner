import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { screenFor } from './guard.js';
import { setUpRequestForm } from './request-form.js';
import { planTrip, GIVE_UP } from './plan.js';
import { showPlan } from './plan-view.js';

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);

function show(name) {
  for (const s of document.querySelectorAll('[data-screen]')) s.hidden = s.dataset.screen !== name;
}

function showError(text) {
  $('error').textContent = text;
  $('error').hidden = !text;
}

async function render(session) {
  const screen = screenFor(location.hash.slice(1) || 'home', session);
  show(screen);
  if (screen !== 'home') return;

  $('email').textContent = session.user.email;
  $('plans').textContent = 'טוען...';
  const { data, error } = await db.from('accounts').select('plan_limit, plans_used').single();
  if (error) {
    $('plans').textContent = '';
    showError('לא הצלחנו לטעון את החשבון. נסו לרענן את הדף.');
    console.error(error);
    return;
  }
  const left = Math.max(data.plan_limit - data.plans_used, 0);
  $('plans').textContent = `תכנוני טיול חינם שנשארו: ${left} מתוך ${data.plan_limit}`;
}

$('google').addEventListener('click', async () => {
  showError('');
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) showError('ההתחברות נכשלה. נסו שוב.');
});

// Reloading clears the plan from the page, so the next person on this device does not see it.
$('signout').addEventListener('click', async () => {
  await db.auth.signOut();
  location.reload();
});

async function callPlanner(body) {
  const { data, error } = await db.functions.invoke('plan-trip', { body });
  if (!error) return data;
  const reply = await error.context?.json?.().catch(() => null);
  return reply?.error ? reply : { error: 'network', message: 'אין חיבור לשרת. מנסים שוב...' };
}

// Shows one of: the form, the progress line, the result.
function planStage(stage) {
  $('trip').hidden = stage !== 'form';
  $('planning').hidden = stage !== 'planning';
  $('plan').hidden = stage !== 'done';
  $('again').hidden = stage !== 'done';
}

async function makePlan(values, request) {
  showError('');
  planStage('planning');
  $('progress').textContent = 'מתחילים לתכנן...';
  const reply = await planTrip(callPlanner, values, (text) => { $('progress').textContent = text; })
    .catch((error) => (console.error(error), { error: 'gave_up', message: GIVE_UP }));
  if (reply.plan) {
    showPlan($('plan'), reply.plan, request.budgetNis);
    planStage('done');
    return;
  }
  planStage('form');
  if (reply.error === 'no_plans') location.hash = 'payment';
  else showError(reply.error === 'network' ? GIVE_UP : reply.message);
  window.scrollTo(0, 0);
}

setUpRequestForm($('trip'), makePlan);
$('again').addEventListener('click', () => planStage('form'));

let current = null;
db.auth.onAuthStateChange((_event, session) => {
  current = session;
  // Supabase asks not to call it again from inside this callback.
  setTimeout(() => render(session), 0);
});
window.addEventListener('hashchange', () => render(current));

// Google sends the reason back in the address when sign-in fails.
if (/error_description=/.test(location.search + location.hash)) showError('ההתחברות נכשלה. נסו שוב.');
