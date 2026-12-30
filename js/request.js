// What a trip request may contain, and the Hebrew message for each thing that is missing.
// Destinations are inside the Green Line only, until the warning and consent exist (issue 13).
export const DESTINATIONS = ['צפון', 'גליל', 'גולן', 'כרמל', 'מרכז', 'ירושלים', 'דרום', 'אילת'];
export const SLEEPING = ['צימר', 'מלון', 'קמפינג'];
export const ACTIVITIES = ['מסלולי הליכה', 'מים ורחצה', 'רפטינג', 'חדרי בריחה', 'אטרקציות לילדים'];
export const FOOD = ['אוכלים בחוץ', 'מכינים מראש', 'מבשלים בטיול'];
export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const MAX_DAYS = 5;
export const MAX_PEOPLE = 15;

// values: the form as typed. today: "YYYY-MM-DD". Returns the request, or the messages to show.
export function readRequest(values, today) {
  const errors = [];
  const from = String(values.from ?? '').trim().slice(0, 60);
  if (!from) errors.push('כתבו מאיפה יוצאים.');
  if (!DESTINATIONS.includes(values.destination)) errors.push('בחרו יעד.');

  const startDate = values.startDate ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) errors.push('בחרו תאריך יציאה.');
  else if (startDate < today) errors.push('תאריך היציאה כבר עבר.');

  const days = Number(values.days);
  const daysOk = Number.isInteger(days) && days >= 1 && days <= MAX_DAYS;
  if (!daysOk) errors.push(`כתבו מספר ימים, מ-1 עד ${MAX_DAYS}.`);

  const budgetNis = Number(values.budget);
  if (!Number.isInteger(budgetNis) || budgetNis <= 0) errors.push('כתבו תקציב בשקלים, במספר שלם.');

  const typed = String(values.birthYears ?? '').split(/[\s,]+/).filter(Boolean);
  const birthYears = typed.map(Number);
  const thisYear = Number(today.slice(0, 4));
  if (!birthYears.length) errors.push('כתבו את שנות הלידה של כל מי שיוצאים לטיול.');
  else if (birthYears.length > MAX_PEOPLE) errors.push(`אפשר לתכנן לעד ${MAX_PEOPLE} אנשים.`);
  else if (!birthYears.every((y) => Number.isInteger(y) && y >= 1900 && y <= thisYear)) errors.push('שנת לידה נכתבת בארבע ספרות, למשל 2016.');

  const sleeping = (values.sleeping ?? []).filter((s) => SLEEPING.includes(s));
  if (daysOk && days > 1 && !sleeping.length) errors.push('בחרו איפה ישנים.');
  const activities = (values.activities ?? []).filter((a) => ACTIVITIES.includes(a));
  if (!activities.length) errors.push('בחרו לפחות סוג פעילות אחד.');
  const food = Object.fromEntries(MEALS.map((m) => [m, values.food?.[m]]));
  if (!MEALS.every((m) => FOOD.includes(food[m]))) errors.push('בחרו איך אוכלים בכל ארוחה.');

  if (errors.length) return { errors, request: null };
  return {
    errors,
    request: {
      from, destination: values.destination, startDate, days, budgetNis, birthYears,
      sleeping: days > 1 ? sleeping : [], activities, food, wishes: String(values.wishes ?? '').trim().slice(0, 300),
    },
  };
}
