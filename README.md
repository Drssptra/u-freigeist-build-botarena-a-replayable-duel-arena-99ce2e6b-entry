# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Drssptra/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-entry/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Drssptra/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-entry/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Autonomous bot strategies compete in sealed-bid delivery-order duels. Watch a duel
order by order, replay any finished duel from its seed, read the round-robin
leaderboard, compare two bot versions on identical tasks, and export/import full
duel logs as JSON. Static files, no network requests, no build step.

## Open the app

Serve the `game/` folder with any static HTTP server and open it in desktop Chrome
(ES modules do not load from a double-clicked file):

```sh
node serve.ts          # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

Deep links for screenshots/sharing: `?screen=arena|replay|league|versions|dev`,
plus `&a=<bot>&b=<bot>&seed=<seed>&step=<0..59>` on the arena.

## The duel

- Exactly **30 delivery orders**: size 1–5 capacity units, price ceiling 8–28 points.
- Each bot starts with **24 capacity units**; cost is **3 points per unit**.
- Every order, both bots see size, ceiling and their own remaining capacity, and
  submit one hidden integer bid or pass. A bid is valid only when
  `cost < bid ≤ ceiling` and the bot has enough capacity.
- **Lowest valid bid wins**; equal bids go to **Seat 1** (fixed priority, shown in
  the UI). The winner spends the capacity and earns `bid − cost`. An order with no
  valid bid goes to nobody.
- The same 30 orders are played **twice with seats swapped** (capacity reset to 24).
  Higher total score wins the duel; equal totals are a draw.

Built-in deterministic bots: **Sprint** (low bids, volume), **Marge** (margin),
**Taktik v1** (adapts to capacity vs orders left), **Zufall-fix** (seeded
pseudo-random), **Dichte** (value density) and **Endspurt** (hoards early, sprints
late). Taktik v2 exists for the version-comparison screen.

Screens: **Arena** (choose bots + seed, play/pause/step both ways, bids, winner,
capacity, running score, 2×30 timeline), **Replay** (open any duel from its seed,
step through, see why each order was won/lost; seed + duel-log hash in large type),
**Leaderboard** (round-robin, both seat orders, W/D/L, 3/1/0 points, average
score), **Versions** (Taktik v1 vs v2 vs the same three opponents on the same
seeds, with every changed order listed), **Developer** (bot interface, JSON
export/import of a full duel log).

Determinism: orders and each bot's `random()` stream derive only from the seed
text — no `Math.random`, no clock in duel logic. Same seed + same bots always
produce the identical duel log and hash.

## Bot interface

A bot is a plain object with one function of the visible state; it never sees the
opponent's bid:

```js
export const myBot = {
  id: 'my-bot',            // unique, stable: it feeds the seeded streams
  name: 'My Bot',
  // visibleState = { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,
  //                  cost, capacityLeft, myScore, random() }
  bid(s) {                 // return one integer bid, or null to pass
    if (s.capacityLeft < s.size) return null;
    const want = s.cost + 2;
    return want <= s.ceiling ? want : null;
  },
};
```

## Add a bot

1. Add a factory like the ones in `game/src/bots.js` (give it a unique `id`, a
   `name`, a `color`, a `tagline`, and a `bid(visibleState)` function).
2. Add it to `BUILT_IN_BOTS` in the same file.
3. Reload — it appears in the arena/replay pickers and joins the round-robin league.

## Layout

- `game/index.html` — page shell and styles
- `game/src/duel-engine.js` — orders, bid validation, two-leg duel, log hash
- `game/src/bots.js` — the six built-in bots + Taktik v2
- `game/src/league-and-versions.js` — round-robin league, version comparison
- `game/src/duel-log-io.js` — duel-log JSON export/import, interface doc
- `game/src/app.js` — the five screens
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes `dossier.json`
  (vendored make.fun library in `vendor/`, unchanged)
- `screenshots/` — 1 arena (cover), 2 replay, 3 leaderboard, 4 version comparison

Run the entry program locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`

MIT licensed; see `LICENSE`. No third-party libraries.
