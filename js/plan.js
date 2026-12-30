// Asks the server function for a plan, one short step at a time, and words it for the screen. No page code here.
export const NOTICE = 'המחירים, הגילאים וימי הפתיחה נאספו מהאינטרנט, וזמני הנסיעה הם הערכה. בדקו באתר של כל מקום לפני שיוצאים.';
export const GIVE_UP = 'לא הצלחנו להשלים את התכנון. נסו שוב בעוד כ-10 דקות; תכנון שלא הסתיים לא נספר.';

const CATEGORIES = { sleep: 'לינה', trail: 'מסלול', attraction: 'אטרקציה', food: 'אוכל' };
// Faults that may pass. 'busy' means the last step is still running; the server frees it after 150 seconds.
const PASSING = { retry: 5000, network: 5000, server: 5000, busy: 15000 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// call(body) returns the function's answer, also when it is an error.
export async function planTrip(call, values, onProgress, wait = sleep) {
  const started = await call({ action: 'start', values });
  if (started.error) return started;
  let reply = started;
  let faults = 0;
  // The server stops a plan at 30 AI calls, so this is only a backstop.
  for (let i = 0; i < 60 && faults <= 12; i++) {
    onProgress(reply.progress ?? reply.message);
    reply = await call({ action: 'next', tripId: started.tripId });
    if (reply.status === 'ready' || reply.status === 'failed') return reply;
    if (!reply.error) faults = 0;
    else if (PASSING[reply.error]) { faults++; await wait(PASSING[reply.error]); }
    else return reply;
  }
  return { error: 'gave_up', message: GIVE_UP };
}

const shortDate = (date) => date.split('-').reverse().map(Number).slice(0, 2).join('.');
const webLink = (url) => (/^https?:\/\//i.test(url ?? '') ? url : null);

export function describePlan({ plan, totalNis, unknownPrices, places }, budgetNis) {
  const notes = [];
  const missing = new Set(unknownPrices).size;
  if (missing) notes.push(`הסכום לא כולל ${missing === 1 ? 'מקום אחד שלא נמצא לו מחיר' : `${missing} מקומות שלא נמצא להם מחיר`}.`);
  if (plan.overBudgetReason) notes.push(`מעל התקציב: ${plan.overBudgetReason}`);
  return {
    summary: plan.summary,
    total: `סה"כ משוער: ₪${totalNis} (התקציב: ₪${budgetNis})`,
    notes,
    days: plan.days.map((day, index) => ({
      title: `יום ${index + 1} · ${shortDate(day.date)}`,
      stops: day.stops.map((stop) => {
        const place = places[stop.placeId];
        const details = [CATEGORIES[place.category]];
        details.push(place.priceNis === null ? 'מחיר לא נמצא, יש לבדוק'
          : `₪${place.priceNis} ${place.per === 'person' ? 'לאדם' : 'לקבוצה'}`);
        if (place.minAge) details.push(`מגיל ${place.minAge}`);
        details.push(`כ-${place.driveMinutes} דקות נסיעה מהבית`);
        const warnings = [];
        if (stop.ageNote) warnings.push(stop.ageNote);
        if (stop.notJoining.length) warnings.push(`לא משתתפים: ילידי ${stop.notJoining.join(', ')}`);
        return { name: place.name, details: details.join(' · '), warnings, url: webLink(place.sourceUrl) };
      }),
    })),
  };
}
