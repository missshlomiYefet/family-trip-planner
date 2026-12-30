# Architecture: Family day-trip planner

Read with [spec.md](spec.md). The drawings are in [docs/flow.drawio](docs/flow.drawio): "User flow" and "Components".

## 1. Components

| Layer | What | Where it runs |
|---|---|---|
| UI | Hebrew, right-to-left, responsive web page: forms, map, lists | GitHub Pages |
| Backend | One function: agent loop, tools, limits, API key | Supabase Edge Function |
| Database | Users, family, trips, consents, usage | Supabase Postgres |
| Sign-in | Google | Supabase Auth + a Google Cloud sign-in client |
| Model | Claude, including web search | Anthropic API |
| Maps | Map tiles, place search, routes | Free OpenStreetMap-based services |
| Boundaries | Green Line and Area A shapes | Files in the repo |

## 2. Flows

**Sign in.** Page → Google → Supabase Auth → the user's row is created on first visit.

**Plan a trip** (the main flow).
1. The page sends the trip details to the function.
2. The function checks who the user is and whether a free plan is left (none left: payment page), then creates a trip and counts it.
3. The page asks for the "next step" until the plan is ready. In each step the function makes one AI call, runs any tool the model asked for, saves the state and returns a progress line.
4. The function checks ages, budget, driving and opening days. If a check fails, the model gets the reason and revises.
5. If anything is beyond the Green Line, the page shows the red warning. The plan is returned only after the consent is saved.
6. The final plan is saved to the trip history.

The function keeps the conversation with the model. The browser sends only the trip details, change requests and the trip id, so it cannot rewrite the AI's instructions.

**Change request.** Same loop on an existing trip, up to 5 times.

**Free trial used up.** The function refuses a third plan and the page shows the payment page: "בבנייה" and the owner's email. No payment service is connected.

## 3. The agent's tools

| Tool | What it does | Check or action |
|---|---|---|
| `web_search` | Built into the Claude API | Finds places to sleep, attractions, food, stores |
| `find_place` | Name to map coordinates | Action |
| `drive_route` | Route and driving time between points | Action |
| `check_area` | Is a point or route beyond the Green Line, or in Area A | Check |
| `check_plan` | Ages, budget, driving per day, opening days | Check |
| `save_plan` | Stores the finished plan in a fixed structure | Action |

The model decides which tool to use and when. The safety and limit checks are ordinary code, so the model cannot skip them: `save_plan` refuses a plan that fails them.

### Built so far (agent/)
A first version of the loop with two tools: `search_places` (saved results in the evals; live search and maps are not connected yet) and `save_plan`, which runs the checks in `agent/checks.js`. It runs from the evals, not yet from the app.

Evals: `npm run evals` runs the 10 cases in `evals/cases.json`. Facts are checked by code, Hebrew wording by `claude-haiku-5-5`. A run stops at $1. GitHub runs them when the agent or the cases change.

### The website's version (`agent/live.js`, `supabase/functions/plan-trip`)
The same instructions, plan shape and checks, with three tools: web search, `record_places` and `save_plan`. A place is accepted only if its link came from the search and it is inside the Green Line. Prices, ages, opening days and driving times are what the model read or estimated. One AI call per step. The limits are counted in the database (`supabase/migrations/0002_planning.sql`). Live since 2026-12-30. The evals cover the shared instructions and checks, not the web search part.

## 4. Storage (Supabase Postgres)

| Table | Key | Main columns |
|---|---|---|
| `accounts` | `user_id` (Supabase user id) | email (unique), plan_limit (default 2), plans_used, created_at |
| `profiles` | `user_id` | home_town, kosher, preferences, onboarding_done, updated_at |
| `family_members` | `id` | user_id, birth_year |
| `trips` | `id` | user_id, destination, start_date, nights, budget_ils, request, plan, status, changes_used, ai_calls, cost_usd, created_at |
| `trip_runs` | `trip_id` | messages (conversation with the model), updated_at |
| `trip_checks` | `trip_id`, `item_id` | user_id, checked_at |
| `consents` | `id` | user_id, trip_id, warning_version, accepted_at |
| `daily_usage` | `day` | plans_started, cost_usd |
| `place_cache` | `query` | result, fetched_at |

Rules (row level security):
- A user can read, change and delete only their own `profiles`, `family_members` and `trip_checks`.
- A user can only read their own `accounts`, `trips` and `consents`. Only the function writes them.
- `trip_runs`, `daily_usage` and `place_cache` are for the function only.

Notes:
- `accounts` is separate from `profiles` so that users cannot change their own free-trial count.
- "Delete my data" removes profiles, family members, trips and ticks. `accounts` stays.
- Each list item in a saved plan has a permanent id, so a tick stays on the right item after a change.
- Ages are calculated from `birth_year` for the trip date, using the safer age (spec.md).

## 5. Model

| Setting | Value | Why |
|---|---|---|
| Model | `claude-sonnet-5-6` | Good at using tools, at half the token price of Opus 5.6. Haiku 5.5 is far cheaper and is worth testing with the evals |
| Effort | medium | Start here; raise it only if evals fail |
| Max output tokens | 8,000 per call | Enough for a plan of up to 5 days |
| Web searches | up to 3 per call, 25 per plan | Keeps each call short and the cost bounded |
| Caching | instructions and history cached | Every call resends the history |

### First real plan (2026-12-30)
One day, four people: 3 AI calls, 34 seconds, $0.17, 27 links seen, 2 places used. One run only.
What was wrong with it:
- A pool with separate hours for men and women was offered to a family that had not asked for it.
- The pool's source was a 2025 news roundup of pool prices, not the pool's own page.
- The day had only two stops.

A first try failed because web search refuses the country code IL in `user_location`; it is no longer sent.

### Cost (estimate before the first run)
Prices from Anthropic's pricing page, December 2026: Sonnet 5.6 costs $2 per million input tokens and $10 per million output tokens; web search costs $10 per 1,000 searches.

One plan with about 25 searches, 300,000 input tokens and 20,000 output tokens: about $0.25 + $0.60 + $0.20 = **about $1**, less with caching. Measure on the first real runs and update this number.

**Evals cost money too.** 10 cases × 3 runs as full plans would be about $30 per run. So:
- Most eval cases use saved search results and test one decision each.
- Full-plan cases are few (2 or 3), run once.
- Evals run only when the instructions, tools or model change, not on every pull request. Tests (with a fake model) run on every pull request.

## 6. Limits

| Limit | Number (proposed) | Enforced by |
|---|---|---|
| Plans per user | 2 | Function, counted in one database transaction |
| Change requests per plan | 5 | Function |
| AI calls per plan | 30 | Function |
| Cost per plan | about $2.50 (≈ ₪8) | Function, from the token counts |
| New plans per day, all users | 10 | Database |
| Tries per user per day, failed ones included | 4 | Database |
| Total spend | set by the owner | Spending limit in the Claude account |

A "too many requests" answer from Claude: wait and retry, and show "רגע, מנסים שוב". A plan that fails because of the app is not counted.

## 7. Hosting and size

| Piece | Plan | Limit that matters |
|---|---|---|
| GitHub Pages | Free | Static files only |
| Supabase Edge Function | Free | 150 seconds per call, 500,000 calls a month |
| Supabase database | Free | 500 MB; the project pauses after a week without activity |

This is why the agent runs as many short steps instead of one long request: a full plan takes longer than one call is allowed to.

## 8. Secrets

| Name | Where it lives | Secret? |
|---|---|---|
| `ANTHROPIC_API_KEY` | Supabase secrets; a second key in GitHub repository secrets for evals; `.env` locally | Yes |
| Google client secret | Supabase Auth settings | Yes |
| Supabase service key | Provided inside the function | Yes |
| Supabase URL and publishable key | In the page | No. The row level security rules protect the data |

`.env` is listed in `.gitignore`. `.env.example` lists names without values.

## 9. Decisions

| Date | Choice | Reason | Revisit if |
|---|---|---|---|
| 2026-12-25 | GitHub Pages for the page | Free, the instructor opens a link | A server is needed to render pages |
| 2026-12-25 | Supabase for database, sign-in and function | One free service covers all three; no second paid key | Plans need more than the free limits |
| 2026-12-25 | Google sign-in | No passwords to store; limits per account | Users without Google matter |
| 2026-12-25 | Agent loop in the function, not the browser | The key and instructions stay out of the user's reach | |
| 2026-12-25 | Short steps | The 150-second limit | Moving to a server without that limit |
| 2026-12-25 | No generated images | No second paid key | A paid version |
| 2026-12-25 | Free map services | No extra key; enough for a demo | Real traffic: their usage rules limit heavy use |
| 2026-12-30 | First version offers destinations inside the Green Line only | The warning and saved consent are not built yet | Issue 13 is done |

## 10. Verification results (issue #3, 2026-12-26)

Tried from the owner's computer, not yet from a Supabase function.

### Place search, routes, stores
- Place search (Nominatim) found towns in the north, south, Golan and Judea and Samaria. It did not find "שמורת הבניאס" or "שמורת טבע בניאס", only "בניאס". The agent must handle "not found" and retry with a shorter name.
- Routes (OSRM demo server) worked in all regions.
- Store search (Overpass) found supermarkets or grocery shops within 8 km of every test point (between 2 and 179).

### Rules of the free services
| Service | Rules that affect us |
|---|---|
| Nominatim | At most 1 request a second, a User-Agent that names the app, cached results, no autocomplete |
| OSRM demo server | At most 1 request a second, **non-commercial use only**, no uptime guarantee |
| OpenStreetMap tiles | Visible "© OpenStreetMap contributors", no bulk or offline download |

**A paid version needs another routing service** (or our own). The current payment page collects no money.

### Boundaries
Source: OpenStreetMap, license ODbL 1.0 (credit OpenStreetMap; changed copies of the data keep the same license).

| Relation | What it covers in our tests | Use |
|---|---|---|
| `1613659` (named West Bank) | The Palestinian-run cities (Areas A and B) | No stops here; warn if a route enters |
| `3791785` (Area C) | Settlements and the roads in Area C | With the one above: "beyond the Green Line" |

- **Neither shape alone is the Green Line.** The first version of the test used only `1613659` and marked Ariel as inside it.
- Combined, 13 test points were classified as expected. East Jerusalem and the Golan are counted as inside, as proposed; still to be confirmed.
- No Area A shape on its own was found in OpenStreetMap, so the app avoids Areas A **and** B. OCHA has an A/B/C file, but it dates to 2004 and its license terms could not be read, so it is not used.
- A drive from Beit Shean to Ein Gedi (road 90) goes beyond the line, so it shows the warning.
- These shapes are a safety aid, not a guarantee. The warning text stays.

### Time of one AI call
Measured twice from the owner's computer with `scripts/time-search.mjs` (Sonnet 5.6, medium effort, up to 3 searches):

| Run | Seconds | Input tokens | Output tokens | About | Result |
|---|---|---|---|---|---|
| 1 | 13.7 | 26,939 | 1,441 | $0.10 | Found nothing (cause not saved) |
| 2 | 26.9 | 69,590 | 3,244 | $0.20 | 3 places, some with prices |

**Time is fine:** well under the 150-second limit. To confirm from inside a Supabase function.

What run 2 showed, to handle when building:
- **Cost is probably higher than section 5 estimates.** One step used about a quarter of the estimated input tokens for a whole plan. Re-measure on a full plan before trusting the $1 figure or the cost limit.
- **Links led to list pages,** not to each place. The agent needs a further step that opens and checks each place.
- **The search filtering code the model wrote failed partway,** which wastes tokens. Compare with the basic web search tool.
- **The answer addressed the reader in masculine Hebrew.** The instructions must ask for plural or neutral wording.
