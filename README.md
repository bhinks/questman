# Questman

A gamified personal **life hub** with a cyberpunk aesthetic. Questman turns the
scattered inputs of a day — quests, habits, chores, projects, workouts, vitals,
media, and the people you keep up with — into one ranked daily board,
and wraps it in an XP/eddies economy so doing the work actually feels like
playing. Self-hosted, single-user, dockerized. The name is short for
*Quest Manager*.

![The Today board — priority contract, day-planner ledger, weather scan, power cell, and session log](docs/screenshots/today.png)
*TODAY: the day's quests ranked by the planner, an AI Handler briefing, a
weather-aware schedule, the power cell, and the live session log.*

## Quick start

1. `cp .env.example .env` and set **`JWT_SECRET`** (`openssl rand -base64 48`),
   your **`HUB_USER_EMAIL` / `HUB_USER_PASSWORD`**, and **`TZ`** (your real
   timezone — daily quests roll over at local midnight). Everything else is
   optional; see [Configuration](#configuration).
2. `docker compose up -d --build`
3. Open `http://localhost:8080` and **JACK IN** with your hub credentials.

AI is **off by default** and turns on nothing until you opt in — see
[What the AI sees](#what-the-ai-sees).

## How it works

**The daily loop.** Open Today and the engine has already assembled your day:
every domain you track feeds candidate quests into one **day planner** that ranks
them (must-do first, then deadlines, weather windows, reward, and shorter tasks)
and fits them to a time budget (4h weekdays / 10h weekends, minus any calendar
commitments). It suggests **what** to do, never **when**. You complete, advance
(counter quests tick `+1` toward a target), **skip**, or **reroll** — and **JACK
IN** to the **Focus Chamber** for a distraction-free timer (count up, or count
down a 15/25/40/55-min limit) that logs real time against estimates.

**The economy.** Completing work earns **XP** (permanent progression on a
`100·n^1.5` curve) and **eddies (€$)** (spendable currency). A full-clear day
ramps an **overclock** multiplier on eddie earns (and banks an R&R credit); a
miss cools it. Big goals become **bosses** with HP you grind down or charge up;
milestones pay out. **Street Cred** is the achievement wall and analytics
(XP velocity, per-module XP, an activity heat grid, and an immutable ledger of
every grant). The **Night Market** is the eddie sink: neon skins, OS shells,
ambient FX, focus-timer faces, Handler personas, data pets, and burnout-relief
consumables (skip/reroll tokens, R&R downtime credits).

**The AI Handler.** A sardonic rogue-AI persona narrates a daily rundown and a
weekly debrief, and surfaces honest cross-domain **insights** ("spend climbs on
low-sleep days — possible pattern"). It only ever *narrates* server-computed
facts — it can't mint XP or eddies, and it sees nothing you haven't granted.

### Life domains (the deck)

| Group | Screen | What it tracks |
|---|---|---|
| **OPS** | Today · Bosses · Handler | the daily board, boss fights, and the Handler feed + weekly debrief |
| **LIFE** | **Habits** | recurring habits ("daemons") and anti-goals ("ICE" — things to avoid; a slip is a "breach") |
| | **Operations** | projects (with sequenced step-tracks + milestones) and their attached chores |
| | **Health** | the Biomonitor — daily vitals/metrics with trend charts, plus workout logging |
| | **Library** | the Braindance backlog — books/movies/shows/games with type, status, platform and genre filters, auto-estimated time-to-finish, a "what fits in N minutes" planner and an import list (a CSV read by its header, like the Rancor export with platform, genre, developer, publisher, release date and players, or plain `title,platform` lines) — plus Steam as a source: sync, playtime, add to backlog |
| | **Social** | the Crew — keep-in-touch contacts with cadence tracking and reach-out nudges |
| **PROGRESSION** | Street Cred · Shop | achievements + analytics, and the Night Market |
| **SYSTEM** | Calibration | CRT/display tuning and the AI Calibration panel |

Everything is closed-loop: do the underlying thing (log a workout,
finish a project task) and the matching quest clears itself and pays out.

## Screenshots

| | |
|:--|:--|
| ![Focus Chamber — distraction-free deep-work timer](docs/screenshots/focus.png) **Focus Chamber** — jack in from anywhere for a distraction-free run; sessions roll up into actual-time-spent per project, habit, chore, or workout. | ![Night Market shop](docs/screenshots/shop.png) **Night Market** — sink eddies into burnout-relief tokens, consumables, loot, and cosmetics: neon skins, fonts, ambient FX, and focus-timer faces. |
| ![Today board reskinned with the Synthwave theme](docs/screenshots/today-synthwave.png) **Live reskins** — every equipped skin remaps the whole HUD's accent palette (Synthwave shown). | |

![Street Cred — XP velocity, per-module XP, activity grid, data-shard ledger](docs/screenshots/progress.png)
*Street Cred: XP velocity, per-module lifetime XP, the activity heat grid, and the
immutable data-shard ledger every grant is written to.*

## Configuration

All settings live in `.env` (copied from `.env.example`, where every variable is
documented inline). Unset optional variables degrade gracefully — the app never
blocks on an external feed.

### Required

| Variable | How to set it |
|---|---|
| `JWT_SECRET` | 32+ random chars: `openssl rand -base64 48` |
| `HUB_USER_EMAIL` / `HUB_USER_PASSWORD` / `HUB_USER_NAME` | your login; the seed provisions this account on first boot |
| `TZ` | your IANA timezone (e.g. `America/New_York`) — all day-based logic uses local midnight here |

### AI (optional — off until you opt in)

| Variable | How to get it |
|---|---|
| `ANTHROPIC_API_KEY` | create a key in the Anthropic Console (<https://platform.claude.com/>). The key alone enables nothing; you still flip the switches in SYS // CALIBRATION. |
| `ANTHROPIC_MODEL` | defaults to `claude-opus-4-8`; `claude-sonnet-4-6` or `claude-haiku-4-5` for lighter/cheaper use |

Prefer to keep AI fully on-box? Point Questman at a local **[Ollama](https://ollama.com)**
node instead (URL + model, set in the AI Calibration panel) — zero cloud egress.
A daily token cap (also in-panel) backstops cost.

### Per-person settings

Everything personal is set by each person in **Settings → Your integrations**,
not in server env: location (or tap *Use my location*), calendar feeds, phone
health uplink and Steam (your 17-digit Steam ID, plus an optional personal Web
API key; the server's optional `STEAM_API_KEY` is only a shared app key). The old
`HUB_LAT` / `HUB_LON` / `CALENDAR_ICS_URL` / `STEAM_USER_ID` env values are copied
onto the first (hub) user once at startup and are otherwise unused.

### Send a quest

The **+ / Quick Capture** sheet has a *For* row: pick someone else in the family
and the quest lands on their Today, tagged "from you", as a small, medium or big
one-off (8/15/25 XP, set by the server). Up to 10 a day per sender.

### Weather-aware chores (optional, keyless)

Set your location in Settings: a town or ZIP, looked up by the server (or
`HUB_LAT` / `HUB_LON` for the first user). Uses [Open-Meteo](https://open-meteo.com),
no key, and only the server talks to it. Outdoor chores then only generate
quests when their weather rule passes, and the planner picks the best window.

**Weather tasks.** Give a one-off task a weather condition (dry that day, dry
days before, a range for the day's high; the ☀ Outdoor preset is a dry day after
2 dry days, highs 60-75 °F) and it needs no date: it lists its good days in the
next two weeks ("Good days: Thu 10, Sat 12") and comes up on Today, badged, on
each of them. A due date, if it has one, is the backstop. The two-week outlook
is cached per place for 6 hours. With no location set, weather tasks wait and
say so. The task API takes `"outdoor": true` or a `"weather"` condition.

### Calendar (optional)

Set `CALENDAR_ICS_URL` to one or more (comma-separated) **private ICS feeds**.
For Google Calendar: *Settings → your calendar → "Integrate calendar" → "Secret
address in iCal format."* Treat that URL like a password. Read-only; it shrinks
the planner's time budget by your real busy time and shows a GRID SCHEDULE
agenda. (The AI only ever sees commitment counts/free-busy, never event titles.)

### Health sync (optional)

Auto-fill vitals from a Pixel Watch / Health Connect. Pair the
[health-connect-webhook](https://github.com/mcnaveen/health-connect-webhook)
Android app and set a shared secret (`INGEST_TOKEN`, 16+ chars:
`openssl rand -hex 24`). Recommended route for a plain-HTTP hub is **pull mode**:
enable the app's **Local HTTP Server**, give your phone a DHCP reservation, and
set `HEALTH_PULL_URL` (+ optional `HEALTH_PULL_TOKEN`, `HEALTH_PULL_MINUTES`,
`HEALTH_BACKFILL_DAYS`). The backend polls the phone, backfills history, and
re-syncs idempotently. Steps/sleep/HR/weight/BP/hydration map straight onto your
daily metrics. (HTTPS hubs can use push mode instead; both are detailed in
`.env.example`.)

### Media time-estimation (optional)

- **Books** — [Open Library](https://openlibrary.org), keyless. Nothing to set.
- **Movies & shows** — [TMDb](https://www.themoviedb.org/settings/api): create a
  free account, request a v3 API key, set `TMDB_API_KEY`.
- **Games** — [IGDB](https://www.igdb.com) via a free Twitch app
  (<https://dev.twitch.tv/console/apps>): create an app, copy the **Client ID**,
  generate a **Client Secret**, set `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`.

Each source falls back to manual entry when unset or when a title isn't found.

### Networking

`WEB_PORT` (default `8080`) and `JWT_EXPIRES_IN` (default `30d`).

## What the AI sees

**Nothing, by default.** Every AI layer ships disabled. To use it you opt in
deliberately in **SYS // CALIBRATION → AI Calibration**:

1. flip the **AI SYSTEMS** master breaker on,
2. enable the features you want (**Quest Synthesis**, **Handler Uplink**),
3. open the per-domain **data-access grants** you're comfortable with.

Even fully enabled, the model only receives **server-computed summaries** — never
raw tables, files, or history — and it cannot mint XP or eddies.

| Grant | Default | When OPEN, prompts may include |
|---|---|---|
| **Biometrics** (health) | sealed | vitals/workout quest prompts, energy tier, weekly sleep/mood averages + weight delta. Never full history. |
| **Contacts** (social) | sealed | the most-neglected contact's name + days since contact. |
| **Grid Schedule** (calendar) | sealed | commitment count, next start time, free/busy minutes. Event titles: never. |

Sealed domains are partitioned out *before* any prompt is built; a sealed
calendar is never even fetched. With everything off (the default), the app still
works fully — quests use rule-based titles and the Handler stays quiet.

## Multi-user (NovaID SSO)

On NovaHQ, members reach Questman through `/auth/sso/questman`, which mints a
short-lived HS256 token (shared `NOVAID_SSO_SECRET`) carrying `email`, `name`,
`modules` and `role`. `POST /api/auth/sso` applies those claims on every SSO
login: `modules` (an array of module keys, `["chores"]` for a non-admin unless
the member's `questman_modules` pref says otherwise; `null` means every module)
becomes the user's `allowedModuleKeys`, with unknown keys dropped and logged;
`role: "admin"` promotes the user and no claim ever demotes one. The
`requireModule` middleware then gates the domain routers server-side
(fitness/vitals, habits/chores, projects, media, steam, social) with a 403
`{"error":"module not enabled"}`, restricted members cannot mint API keys, and
the SPA trims its chrome to match (Bosses, Handler and the
AI/API-key panels of Calibration are hidden; chores live on Operations). The
trim is enforced too: a restricted member's `PUT /api/settings` may carry only
the display and R&R knobs (any AI, Ollama, calendar or health-pull field is a
403), and `POST /api/settings/ingest-token` plus `/api/settings/models` are
refused outright, `PUT /api/handler/persona` accepts only `persona` from a
restricted member (the `enabled` breaker is unrestricted-only), and the whole
integrations panel (weather location, calendar and health pull) is hidden and
refused for restricted members, not just the AI and API-key panels. A
brand-new SSO account whose token has no `modules` claim starts chores-only
unless `role` is `admin`. The email is the SSO binding key, so `PUT
/api/auth/me` refuses an `email` change from a non-admin (403), and the
`role: "admin"` promotion applies only to rows SSO itself created (they carry
an unusable `!sso` password marker instead of a bcrypt hash); a row that got
its address any other way keeps its role and the login is logged at warn.
`PUT /api/admin/users/:id` remains the manual override for `allowedModuleKeys`
and `role`; a change there applies on the next request, while a change in the
NovaHQ admin panel lands the next time the member clicks the Questman card.

## Operating

```sh
docker compose up -d --build      # start / rebuild after code changes
docker compose logs -f backend    # tail backend logs
docker compose down               # stop
docker compose down -v            # stop + wipe the data volume (fresh slate)
```

Dev mode (no Docker): `npm run dev` in both `backend/` and `web/` — backend on
`:3001`, Vite on `:5173`. Tests: `npm test` in `backend/`; the web nav tests in
`web/tests/` run on the backend's vitest binary until `web/` gets its own
runner (`cd web && ../backend/node_modules/.bin/vitest run --root . --dir tests`). A seeded **demo account** (`demo@questman.app` /
`demo123`) exists for clicking around without your real data; run
`npm run db:seed` in `backend/` to (re)create it.

## Stack & layout

| Dir | What |
|---|---|
| `backend/` | Node + Express + Prisma (SQLite) + Socket.io + JWT. Quest engine, gamification core, AI gateway. |
| `web/` | React 19 + Vite + TypeScript. A ~1,500-line hand-authored cyberpunk design system (no Tailwind utilities) — clipped panels, a calibratable CRT frame, neon skins, and stackable ambient FX. |
| `docker-compose.yml` | two services + a persistent SQLite volume. |
| `.env.example` | the documented environment template. |

### Privacy posture

Self-hosted: your data lives in a SQLite volume on your own hardware — no
third-party service sees it. No analytics, no telemetry. AI is opt-in per
feature and per domain. The server owns the entire economy; the model only
narrates.
