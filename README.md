# Team 8381 - Season Tracker (BIOBUZZ 2026–27)

A public site tracking everything knowable about **FIRST Tech Challenge team 8381**
(San Mateo, CA · NorCal Peninsula League). OPR and advancement context against the
league, NorCal, and the world. Built with Next.js (App Router), TypeScript, and
Tailwind; deploys on Vercel. Stats need no database of their own; the shared
scouting tool uses a managed Supabase project (with a local-only fallback).

Answers four questions in under ten seconds: How good are we? Are we on track to
advance, and what do we need? What happened last match and why? Who's next?

## Data sources

- **FTCScout** (`https://api.ftcscout.org/rest/v1`) - primary, **no auth**. Team
  metadata, season OPR (split four ways with world rank), per-event stats, and
  match data with score breakdowns.
- **Official FIRST API** (`https://ftc-api.firstinspires.org/v2.0`) - source of
  truth and the **only** source for league rankings, playoff alliances, and
  awards. Requires credentials (HTTP Basic), used **server-side only**.

The site **works with no FIRST credentials** (FTCScout alone). Official-API-only
features show a clear "requires FIRST API key" state instead of crashing.

## Season parameters (the off-by-one trap)

Three different year numbers, on purpose - do not "fix" them:

| Source | Parameter | Value |
| --- | --- | --- |
| FTCScout | `season` | **2026** |
| FIRST API **v2.0** | `season` (kickoff year) | **2026** |
| FIRST API **v3** | `cmpYear` (championship year) | **2027** |

This project uses the FIRST **v2.0** API (pinned). All of these live in
`src/lib/constants.ts`.

## Getting a FIRST API key

1. Go to <https://ftc-events.firstinspires.org/services/API>.
2. Request a key - you'll get a **username** and an **authorization token**.
3. Put them in `.env.local` (local) or Vercel env vars (prod). See below.

## Environment variables

Copy `.env.example` to `.env.local` and fill in:

```
FIRST_API_USERNAME=          # your FIRST API username
FIRST_API_TOKEN=             # your FIRST API authorization token
REVALIDATE_SECRET=           # optional: protects /api/revalidate (on-demand cache refresh)
NEXT_PUBLIC_SUPABASE_URL=    # optional: shared scouting backend (defaults to the committed project)
NEXT_PUBLIC_SUPABASE_ANON_KEY= # optional: Supabase publishable key (public-safe; defaults committed)
```

The FIRST token is read only in server code (`src/lib/first.ts`) and **never**
reaches the client. The Supabase values are optional: the project URL and
publishable key are embedded with safe defaults, so scouting works without any
env setup (the publishable key is designed to be public and is guarded by Row
Level Security). Set the `NEXT_PUBLIC_SUPABASE_*` vars only to point at a
different project.

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in your FIRST credentials (optional)
npm run dev                  # http://localhost:3000
npm test                     # unit tests (InvERF, OPR solver, RP, league math)
npm run build                # production build
```

## Vercel deployment

This is a stock Next.js App Router app - Vercel needs **no special build or
output settings**.

1. **Import the repo** into Vercel. It auto-detects Next.js.
   - Framework preset: **Next.js** (auto)
   - Build command: `next build` (default - leave blank)
   - Output directory: default (leave blank; do **not** set `out/` - this is not
     a static export)
   - Install command: `npm install` (default)
   - Node.js version: **20.x or newer** (default is fine)
2. **Add environment variables** (Project → Settings → Environment Variables),
   for the **Production** (and Preview, if you want) environments:
   - `FIRST_API_USERNAME`
   - `FIRST_API_TOKEN`
   - `REVALIDATE_SECRET` (optional; enables the `/api/revalidate` refresh route)
   - `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (optional; only
     to override the committed scouting backend)

   You can skip these entirely and the site still works on FTCScout data; league
   standings, alliances, and awards will show a "requires FIRST API key" state.
   These are plain env vars (not build-time `NEXT_PUBLIC_*`), so they stay
   server-side - exactly what we want for the token.
3. **Deploy.** That's it. No database, no edge config, no custom regions needed.

Notes:
- Pages use `next: { revalidate }` (ISR): 60s for live/in-progress data, 1h for
  season aggregates, 24h for static reference. Vercel serves cached pages and
  revalidates in the background - fast on bad pit wifi.
- No `vercel.json` is required - the app is fully zero-config on Vercel.
- If you change env vars, redeploy (or use Vercel's "Redeploy") so the server
  picks them up.

> Running the dev/build **inside the Claude Code cloud container**? Node's
> `fetch` needs the agent proxy: prefix commands with
> `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`. This is a
> container quirk only - **Vercel needs none of this.**

## Overriding advancement slot counts

NorCal publishes advancement numbers per event; regional allocations post on
FTC-Events starting early December. Until they're official, the site uses last
season's observed values and shows an **"unofficial · set manually"** banner.

Edit **`src/config/slots.ts`**:

- `SLOT_CONFIG` - NorCal-wide totals and the default per-event slot count.
  Flip `official: true` once allocations are published.
- `EVENT_SLOTS` - per-event overrides, keyed by event code.

Nothing else in the app hardcodes these numbers.

## Project layout

```
src/
  app/            # routes (dashboard, matches, stats, advancement, league,
                  #   events, awards, scoring, compare) - server components
  components/     # UI primitives + hand-rolled SVG charts (SSR, no JS needed)
  lib/
    constants.ts  # team/season/league identifiers, league divisors
    ftcscout.ts   # FTCScout client (Zod-validated, graceful failure)
    first.ts      # FIRST API client (server-only, Basic auth, no-cred fallback)
    opr.ts        # OPR / NP-OPR / DPR / CCWM least-squares solver (Cholesky)
    inverf.ts     # inverse error fn + qualification-phase advancement points
    advancement.ts# advancement points + tiebreakers + slot config
    league.ts     # 10-match meet normalization + best-10-meets+tourney (÷15)
    scoring.ts    # BIOBUZZ scoring model + RP thresholds + calculator
    predict.ts    # win-probability + RP-outcome model + backtest
    matches.ts    # team-centric match views + OPR observation builders
  config/slots.ts # ← edit for official advancement slot counts
```

## The league math most sites get wrong

- **Meet phase:** ranking RP is averaged over a **constant 10** matches,
  regardless of how many are played. 8381 with 22 RP over 5 matches shows as
  **2.20**, not 4.40. The `/league` page shows both the normalized (official)
  figure and a pace-adjusted projection.
- **League tournament:** final standings combine each team's **best 10 meet
  matches** with **all 5 tournament matches** - averaged over **15** (10/15 from
  meets, 5/15 from the tournament). The divisor flips from 10 to 15; it does not
  stay at 10.
- Surrogate / no-show / DQ matches are excluded from every aggregate and OPR.
- Fouls credit the **opponent** (not deducted from the offender) - which is why
  NP-OPR (excluding fouls) is computed alongside OPR.

## Scouting (`/scouting`)

Shared pit + match scouting backed by **Supabase** (PostgREST): match entries,
pit profiles and the alliance picklist pool across every scout's device in real
time. A client-side team password gates entry and tags each row with a scout
name; the data itself is guarded by Supabase Row Level Security. With no
Supabase project configured it falls back to per-device `localStorage`, and CSV
export works in either mode. See `src/lib/scouting/`.

## Driver practice (`/practice`)

A physics sim for driver reps: top-down 2D and a 3D driver-view, a bot roster +
custom/your-robot builder, a real undershooter ballistic model (65° lob that
arcs into the raised hive cell), and a selectable 1-tip / 2-tip autonomous. See
`src/lib/practice/` and `src/components/practice/`.

## Telemetry analyzer (`/telemetry`)

A native rebuild of our offline FTC telemetry analyzer, gated behind the same
team password as scouting. Loads 8381's logged match telemetry (pose, drive
commands, velocity/current, loop timing, turret aim, shooter, up sensor, intake)
and plots it across linked canvas panels with a field-path trajectory and an
activity breakdown. Hover for a shared cursor, drag to pan, scroll to zoom, click
to lock a moment across every panel. League Meet 1's five matches are preloaded
(mapped to Quals 1/5/11/13/16 with the correct alliance frame); you can also drop
in any CSV to review it on-device (not saved). Each match with telemetry also
embeds a collapsed analyzer on its `/matches/...` page. The pure parsing/analysis
logic is in `src/lib/telemetry/` (unit-tested); the canvas panels are in
`src/components/telemetry/`.

## Leaving room for v2

Structured for, but not yet built: historical OPR snapshots (needs persistence),
synchronized match video in the telemetry analyzer, shared/uploaded telemetry
beyond Meet 1, per-person scouting logins (Supabase Auth instead of the shared
password), and push notifications.

---

Data from FTCScout and the official FIRST API. Not affiliated with *FIRST*.
Stats are unofficial - verify against official results.
