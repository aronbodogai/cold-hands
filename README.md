# Cold Hands

A hidden-role party game for 5 to 12 people in one room, each with a phone. Touch someone every round or turn into a zombie, but some of the hands are already cold.

Play it at https://cold-hands.aroncreates.com. English and Hungarian. Bots can fill seats, and any browser can be the TV. The rules are in [GAME_RULES.md](GAME_RULES.md), choices made along the way in [DECISIONS.md](DECISIONS.md).

## Run it

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run types
npm run dev
```

Open the printed address. "Play against bots" runs a whole game in the browser without a room.

`npm run check` runs every check. It needs TruffleHog (see `scripts/secret-scan.mjs`).

`node scripts/leak-test.mjs` plays a whole game against the running server and checks every message for secrets (about 2.5 minutes).

## Layout

- `src/engine`: pure, seeded rules. `projection.ts` is the only way state leaves the server.
- `src/worker`: one Cloudflare Worker, one Durable Object per room, and MCP tools at `/mcp`.
- `src/client`: React phone and TV screens; `figure/` is the three.js person and transformation.
- `src/shared/i18n`: every text, in English and Hungarian. A test fails when a key is missing.
- `art`: how the person, the previews and the mockups are made.

Inspired by the Zombie Game in *The Genius*. Not affiliated with the show. The people are generic MakeHuman models (CC0), not real persons; see [THIRD_PARTY.md](THIRD_PARTY.md).
