# Even Odds design system

A quiet, high-contrast duel table. The two tiles are the only strong shapes on the screen. System fonts, so the game works offline.

## Tokens

One dark theme (see `DECISIONS.md`).

| Role | Value |
| --- | --- |
| Ground | `#24272c` |
| Surface | `#2f333a` |
| Line | `#4a505a` |
| Control border | `#858c97` |
| Text | `#f5f5f2` |
| Secondary text | `#b9bec7` |
| Black tile | `#08090a`, border `#858c97` |
| White tile | `#f5f5f2` |
| Even icon | circle `#5ba8ff` |
| Odd icon | triangle `#d95a00` |

Radii: 10 px controls, 12 px seats and hand tiles, 16 px dialogs.

## Rules

- Every tile shows its colour, icon and, where there is room, the word Even or Odd. Small history tiles carry the word as their accessible name.
- The icon depends on the colour only. A different icon per number would reveal the number.
- One white primary button per screen.
- Touch targets are at least 44 px. Usable at 360 px.
- The last five seconds invert the clock. The digits carry the information.
- Respect `prefers-reduced-motion`.

## Screens

- **Home:** language switch, premise, new duel, join by code, rules.
- **Lobby:** code, link and QR, add a TV, two seats, settings, start.
- **Duel:** scores and clock, two tiles, hand, colour history, opponent's tile counts.
- **Result:** who won the round and who leads next, 6 seconds, no opponent number.
- **End:** score, reason, every number round by round, rematch.
- **TV (`/tv`):** a large QR code that the host scans with the camera button in the lobby, then the public board, then the revealed table.
