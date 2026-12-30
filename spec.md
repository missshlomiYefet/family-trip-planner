# Spec: Family day-trip planner (working name: "יוצאים לטיול")

An AI agent that plans a family trip inside Israel: where to sleep, what to do, what to eat, what to pack and what to buy.

Numbers marked (proposed) are not yet confirmed.

## 1. Users

- **Who:** a parent planning a trip for their family, including large families.
- **How many:** up to about 10 people using it (proposed). Built for a demo and a course project.
- **From where:** phone or desktop browser. The layout is responsive.
- **How often:** a few times a year, mostly before holidays and school vacations.
- **Starting point:** always the family's home, so anything at home can be packed.

## 2. Jobs

1. Plan the trip: places to sleep, trails and attractions that fit every child's age, and places to eat, within the budget.
2. Prepare the family: a packing list, a cooking equipment list, and shopping lists split into "buy before leaving" and "buy near where we stay".
3. Show the plan: a day-by-day schedule with a map of Israel and the driving route between stops.

### Inputs
- Family members, adults and children, with the **year of birth** of each one (no names, no full date of birth)
- Home address or town (starting point)
- Destination area in Israel
- Dates or number of days and nights
- Total budget in NIS
- Sleeping preference: צימר, hotel, camping (proposed)
- Activity preferences: hiking, water, rafting, escape rooms and so on
- Food preference per meal: eat out, prepare in advance, or cook on the trip
- Kosher and dietary needs (proposed)
- Trip includes Shabbat or a holiday (derived from dates, proposed)

### Ages from birth years
- Ages are calculated for the date of the trip, so they update by themselves.
- A birth year gives two possible ages. The app assumes the **safer** one: the younger for a minimum age, the older for a maximum age.
- When a child is near an activity's age limit, the plan says so and asks the parent to check, for example "מגיל 8, בדקו שהילד כבר בן 8".

### Ticking the lists
Ticks on the packing and shopping lists are saved and show on every device.

### Food flow
- If the family cooks, the agent suggests recipes and the user chooses.
- The equipment list follows from the chosen recipes (pot, גזיה, gas canister, matches, oil, spices, spoons, knives, disposable plates, cutting boards, salt, pepper).
- "Buy before leaving": items for the road and the first day, and anything that keeps well (tuna, frozen chicken in a צידנית, oil, spices, onions, hot dogs).
- "Buy there": things that spoil or are bulky (dairy, bread and buns, vegetables, watermelon, large amounts of water), with a supermarket or מכולת near where they stay, for day 2 onwards.

### Essentials list
Bandages and first aid, water, hats, change of clothes, bathing suits when the plan includes water, sunscreen, phone chargers and similar.

## 3. Language, money, area

- All app text is in **Hebrew**, right to left.
- All prices and budgets are in **NIS (₪)**.
- **Israel only**, including יהודה ושומרון.

## 4. Safety warning (beyond the Green Line)

- **When:** shown only if a chosen destination, stop or route is outside the Green Line (הקו הירוק). Not shown otherwise.
- **Look:** a clear red warning that blocks continuing.
- **Text (draft):**
  > **אזהרה:** חלק מהטיול נמצא ביהודה ושומרון. יש לבדוק בזהירות את המצב הביטחוני לפני היציאה. **אין להסתמך על המסלולים באפליקציה לצורך נהיגה.** הכניסה לשטחי A אסורה לישראלים על פי חוק.
- **Consent:** the user ticks "קראתי והבנתי" before continuing.
- **Saved in the database:** user id, date and time, warning text version, trip id.
- If the trip changes, the check runs again.
- The agent does not plan stops in Area A.

## 5. Onboarding

Three short screens, skippable, shown on the first visit:
1. What the app does.
2. What to have ready: ages, budget, destination.
3. Prices and availability are estimates. Check before you book or drive.

Then the sign-in screen: **Sign in with Google**. Nothing else in the app is available without signing in.

Family details are saved after the first time, so a returning user does not enter them again. Onboarding is not shown again.

### Sign-in, saved data and free use
- Sign-in is required to use the app.
- **Free trial: 2 trip plans per user.** More requires payment.
- A third attempt opens the **payment page**, which in this version only says "בבנייה" and gives the owner's email (missshlomi@gmail.com) for anyone who wants more. No money is collected.
- The app's owner can raise the limit for one user (for example the course instructor).
- One plan includes up to 5 change requests.
- A plan that fails because of the app does not count.
- **"הטיולים שלי"** lists past trips; opening one does not use up a plan.
- **"מחיקת הנתונים שלי"** deletes family details and trips. The email and the count of used plans are kept, so the free limit cannot be reset.
- The API key belongs to the app's owner. Users never see it or enter one.

## 6. Speed per job

| Job | Speed | How |
|---|---|---|
| Onboarding, forms, lists | Instant | In the browser |
| Recipe suggestions | Seconds | Streamed |
| Full trip plan | 1 to 5 minutes (estimate, to be measured) | Agent runs with visible progress |
| Change request ("cheaper", "less driving") | About a minute (estimate) | Agent revises the existing plan |

## 7. Data

| Data | Where | Kept | Sensitive |
|---|---|---|---|
| Claude API key | Server secret | Until replaced | Yes. Never reaches the browser or the repo |
| Email (from Google) | Database | While the account exists | Yes |
| Family members' birth years, home town | Database | Until the user deletes them | Yes (children's details) |
| Trip history | Database | Until the user deletes it | Yes |
| Warning consent | Database | 1 year (proposed) | Low |

Each user can see only their own data. No names of family members are asked for.

## 8. Limits (proposed)

- 2 trip plans per user.
- 5 change requests per plan.
- 30 AI calls per plan, including changes.
- Cost per plan: stop at about ₪8 of API use and tell the user.
- Web searches per plan: 25.
- All users together: 10 new plans a day.
- One user: 4 tries a day, failed ones included.
- Family size: 1 to 15. Trip length: 1 to 5 days.

## 9. Agent behavior

The agent chooses its next step based on what it finds. Its tools:

- search the web (places to sleep, attractions, food, stores)
- check an attraction's age and height limits
- calculate driving time and route
- check whether a point or route is beyond the Green Line
- add up the cost against the budget

Before showing a plan it checks: ages fit, total is within budget, driving is reasonable, places are open on those days. If a check fails, it revises.

It never invents a price, link or age limit. If it cannot find one, it says "לא נמצא, יש לבדוק".

## 10. Not in version 1

- Booking or payment
- Live prices or availability
- Trips outside Israel
- Turn-by-turn navigation
- Passwords of our own (sign-in is through Google only)
- Real payment (only the "בבנייה" page)
- Native phone app
- Later, after the basics work: photos of places, a drawing-style illustrated map with a moving car

## 11. Done when (a stranger can check each)

1. The first visit shows onboarding; it can be skipped.
2. The whole app reads in Hebrew, right to left.
3. It works on a phone width and a desktop width without sideways scrolling.
4. A family of 8 can be entered by birth year, and next year the ages have updated by themselves.
5. Every activity in the plan fits the youngest child, or says who cannot join.
6. The estimated total is in ₪ and is not above the budget, or the app says why it cannot be.
7. A destination beyond the Green Line shows the red warning; one inside does not.
8. The user cannot continue past the warning without ticking it, and the tick is saved in the database.
9. The plan shows each day, each stop, and the route on a map.
10. Cooking meals produce an equipment list matching the chosen recipes.
11. Shopping is split into "before leaving" and "near where we stay", with a named store.
12. The API key appears nowhere in the repo, the page or the database tables.
13. A user can sign in with Google, and on the next visit the family details are already filled in.
14. Past trips appear under "הטיולים שלי".
15. A third trip plan by the same user opens the payment page with "בבנייה" and the contact email.
16. One user cannot see another user's data.
17. Without signing in, no screen beyond onboarding and sign-in can be reached.
18. A child near an activity's age limit is flagged, never assumed to be old enough.
19. A ticked list item is still ticked after signing in on another device.
