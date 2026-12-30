// The checks a plan must pass. Ordinary code, so the model cannot skip them.
export const MAX_DRIVE_MINUTES_PER_DAY = 240;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function tripDates(request) {
  const start = new Date(`${request.startDate}T00:00:00Z`);
  return Array.from({ length: request.days }, (_, i) => new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10));
}

export function checkPlan(plan, request, places) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const year = Number(request.startDate.slice(0, 4));
  const dates = tripDates(request);
  const problems = [];
  let totalNis = 0;
  let warning = false;
  const unknownPrices = [];

  if (plan.days.map((d) => d.date).join() !== dates.join()) problems.push(`the plan must cover exactly these dates: ${dates.join(', ')}`);

  plan.days.forEach((day, index) => {
    const weekday = WEEKDAYS[new Date(`${day.date}T00:00:00Z`).getUTCDay()];
    let farthest = 0;
    if (!day.stops.length) problems.push(`${day.date} has no stops`);
    for (const stop of day.stops) {
      const place = byId.get(stop.placeId);
      if (!place) { problems.push(`unknown place "${stop.placeId}"`); continue; }
      if (place.area === 'A') problems.push(`${place.id} is in Area A, which Israelis may not enter`);
      if (place.closedOn?.includes(weekday)) problems.push(`${place.id} is closed on ${day.date}`);
      if (place.beyondGreenLine) warning = true;
      farthest = Math.max(farthest, place.driveMinutes);

      for (const birthYear of request.birthYears) {
        const youngest = year - birthYear - 1;
        if (!place.minAge || youngest >= place.minAge || stop.notJoining.includes(birthYear)) continue;
        if (youngest + 1 < place.minAge) problems.push(`born ${birthYear} is too young for ${place.id} (from age ${place.minAge})`);
        else if (!stop.ageNote.trim()) problems.push(`born ${birthYear} is close to the age limit of ${place.id}: add an ageNote`);
      }

      const people = request.birthYears.filter((y) => !stop.notJoining.includes(y)).length;
      if (place.priceNis === null) unknownPrices.push(place.id);
      else totalNis += place.per === 'person' ? place.priceNis * people : place.priceNis;
    }
    if (farthest * 2 > MAX_DRIVE_MINUTES_PER_DAY) problems.push(`too much driving on ${day.date}: ${farthest * 2} minutes`);
    if (index < plan.days.length - 1 && !day.stops.some((s) => byId.get(s.placeId)?.category === 'sleep')) problems.push(`no place to sleep on ${day.date}`);
  });

  if (totalNis > request.budgetNis && !plan.overBudgetReason.trim()) problems.push(`total ₪${totalNis} is above the budget of ₪${request.budgetNis}`);
  return { problems, totalNis, warning, unknownPrices };
}
