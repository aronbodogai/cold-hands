# Even Odds

A two-player duel with nine tiles. Each round both players play one tile, and the higher number scores. You see whether your opponent's tile is even or odd, but never the number.

Play it at https://even-odds.aroncreates.com. English and Hungarian. Phones are the controllers, and any browser can be the TV: open `/tv` on it and scan its QR code from the lobby.

The rules are in [GAME_RULES.md](GAME_RULES.md), choices made along the way in [DECISIONS.md](DECISIONS.md).

## Run it

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run types
npm run dev
```

`npm run check` runs every check. It needs TruffleHog (see `scripts/secret-scan.mjs`).

## Layout

- `src/engine`: pure, seeded rules. `projection.ts` is the only way state leaves the server.
- `src/worker`: one Cloudflare Worker, one Durable Object per room, and MCP tools at `/mcp`.
- `src/client`: React phone and TV screens.
- `src/shared/i18n`: every text, in English and Hungarian. A test fails when a key is missing.

Inspired by the Black & White match in *The Genius*. Not affiliated with the show; all text and artwork are original.
