# Even Odds

Approved by the owner on 2026-12-24 as the build input. Best-of-three (§10) is still open; this version plays one game per match.

## 1. Summary

- **Pitch:** Two players hold the same nine tiles, numbered 0 to 8. Each round both play one tile face down, and the higher number scores. You see the colour of your opponent's tile, which tells you odd or even, and you learn who won. You don't see the number.
- **Inspiration:** The Black & White death match from *The Genius*, first listed in season 2. The name Even Odds is original to this project, and the presentation and assets must be too.
- **Production domain:** `even-odds.aroncreates.com`.

## 2. Table

- **Players:** Exactly 2 seats. At least one is human. A host may play or run the room from a separate host view.
- **Spectators and TVs:** Up to 8 spectators and 4 paired TVs. They see only public information, so a player who looks at the TV gains nothing.
- **Bots:** The host may fill one seat with a labelled bot. It picks uniformly from its remaining tiles using its own seeded random stream. It never sees a hidden number.
- **MCP agents:** Allowed as labelled seats when the host enables them.

## 3. Round flow and timing

1. **Start.** Lock the roster and language. Each player receives tiles 0 to 8. The seed picks who leads round 1.
2. **Lead, up to 30 seconds.** The leader plays one remaining tile. Its colour becomes public immediately.
3. **Follow, up to 30 seconds.** The other player sees that colour, then plays one remaining tile. Its colour becomes public.
4. **Result, 6 seconds.** Every screen shows both colours, who won the round or that it was a draw, and the score. No numbers are shown.
5. **Finish.** The game ends after 9 rounds, or earlier once the trailing player can't catch up (§4.3). All tile numbers are then revealed round by round.

Timing model is `turn-based`. A full game takes at most 9 minutes 54 seconds, and a tied game with its replay at most 19 minutes 48 seconds, before the final reveal. The hard cap is 25 minutes from Start.

## 4. Exact rules

### 4.1 Tiles

| Colour | Numbers | Tiles per player |
| --- | --- | ---: |
| Black | 0, 2, 4, 6, 8 (even) | 5 |
| White | 1, 3, 5, 7 (odd) | 4 |

Each tile is played at most once per game. A tile is locked in when the server accepts it and can't be changed.

### 4.2 A round

1. The higher number wins the round and scores 1 point. Equal numbers are a draw and score nothing. Colour has no effect on who wins.
2. The round winner leads the next round. After a draw, the same player leads again.
3. If a turn timer runs out, the server plays a uniformly random remaining tile from the seeded stream. Everyone sees that the turn timed out. Only the owner sees which number was played.
4. A disconnected player's timer keeps running, and they can reconnect at any time. If the host removes a player after Start, that player forfeits.

### 4.3 Score and winner

- Most points after 9 rounds wins.
- End the game early when a player's lead is greater than the number of rounds left.
- If the score is tied after 9 rounds, play one replay game with fresh tiles, led by the player who followed in round 1. If the replay is also tied, the match is a shared draw.
- If the hard cap interrupts a game, the higher score in that game wins. An equal score is a shared draw.

### 4.4 Randomness and replay

The room seed determines the first leader, timeout tiles and bot choices. The seed and accepted plays are sufficient to reproduce the match. The seed stays private until the match ends, because it could reveal timeout tiles.

## 5. Hidden information and server authority

| State | Owner | Opponent and host | Spectators and TV | Reveal |
| --- | --- | --- | --- | --- |
| Whose turn it is, timer, score, round results | Yes | Yes | Yes | Immediately |
| Colour of a played tile | Yes | Yes | Yes | When the server accepts it |
| Count of black and white tiles left per player | Yes | Yes | Yes | Always public |
| Number on a played tile | Yes | Private | Private | After the match ends |
| Numbers still in hand | Yes | Private | Private | After the match ends |
| Tile selected but not confirmed | Yes | Private | Private | Never |

The colours of earlier rounds and the number of black and white tiles each player has left stay on screen. Which numbers are left is never shown.

If a tied game leads to a replay, the first game's numbers stay hidden until the match ends. A host who holds a seat gets no extra information.

## 6. Languages and presentation

- English and Hungarian are both required from the first version. Korean is optional.
- Build with i18n from the start. Every visible text, `aria-label` and error message comes from a language file, and no text is hard-coded in components. A check fails when a key is missing in either language.
- Use whole sentences with placeholders instead of joining fragments, because Hungarian word order and suffixes differ from English. Format numbers and plurals with `Intl`.
- The home screen has a language switch and starts from the browser's language, falling back to English. The host picks the room language in the lobby, and the room locks it at Start.
- The name Even Odds stays the same in every language.
- Generated English narration and the animated How to Play walkthrough are on. Show choosing a tile first, then one full round, then what a player can work out from the result.
- The game works on an offline LAN.
- The phone shows your own tiles, a history of your plays with their results, and your opponent's colours. The TV shows the two face-down tiles, the score and the colour history.
- Never rely on colour alone. Every tile also carries a coloured icon and a text label, on phones, the TV and in the colour history:
  - Black tiles: blue circle, labelled "Even".
  - White tiles: orange triangle, labelled "Odd". Three sides make it easy to remember as odd.
- All tiles of one colour use the same icon, size and position. A different icon per number would reveal the hidden number.
- Check the icons in greyscale and with colour-blindness simulation. The shapes must be distinguishable without their colours.
- Visual mood is a quiet, high-contrast duel table.

## 7. Changes to the baseline requirements

| ID | Change | Reason |
| --- | --- | --- |
| NFR-PERF-1 | Relax to p95 ≤ 500 ms | §3: turns are 30 seconds and speed doesn't affect the result |
| NFR-GAME-1 | Played numbers never reach another seat, the host, a spectator or a TV before the match ends. Test every WebSocket frame and MCP response for each viewer role. | §5: the hidden numbers are the whole game |
| NFR-GAME-2 | A turn that times out is resolved by the server without revealing the number | §4.2: a predictable fallback tile would leak |

## 8. Worked examples

**A normal round.** Ada leads 6, so Béla sees black. Béla plays 7, which shows white. Béla scores and leads the next round. Ada's 6 lost to a white tile, which can only be the 7.

**A draw.** Béla leads 4 and Ada also plays 4. Nobody scores and Béla leads again. Both players know the other used a 4.

**Early finish.** After 6 rounds Ada leads 5–1. Three rounds remain and her lead is 4, so the game ends. At 4–1 her lead would be 3, which Béla could still tie, so play would continue.

## 9. Strategy notes

- The 8 can never lose. It can only draw against the other 8.
- The 0 can never win, so use it when you expect to lose the round anyway.
- Winning by a small margin saves your strong tiles. Beating a 1 with an 8 wastes the 8.
- Following lets you see a colour first. Winning a round gives that advantage away.

## 10. Open questions

- **Length:** the draft uses one game per match. Should it be best of three?
- **Variants:** Black & White II and Betting Black & White are left out of this draft. Their full rules aren't in the queue's source and still need a reliable reference.

## 11. Rule sources

- [Queue source ranking](https://github.com/aronbodogai/brain-games-queue), rank 2: face-down tiles, visible odd or even colour, and the higher tile scoring.
- [Fan-run version on the Smogon forums](https://www.smogon.com/forums/posts/8316621/), seen through search results only: numbers 0 to 8, even black and odd white, hidden numbers, the round winner leading next, and the previous round winner leading again after a draw. Check these against the show before building.
