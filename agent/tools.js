// The tool shapes, shared by the evals (agent.js) and the website (live.js). No file or Node imports.
export const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const string = { type: 'string' };

export const SEARCH_PLACES = {
  name: 'search_places',
  description: 'Lists places to sleep, visit and eat for this trip, with price, minimum age, closed days and driving minutes from home.',
  strict: true,
  input_schema: object({ query: string }),
};

export const SAVE_PLAN = {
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
};
