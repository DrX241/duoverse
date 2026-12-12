# DUOVERSE: product specification (condensed) and implementation status

Source: the original "Product Vision & Software Development Specification" brief (French). This document condenses it and records **what is actually implemented**. Status uses the legend from ROADMAP.md.

## Vision

DUOVERSE is a video-game platform for two, not a quiz app. It serves couples who live together or apart. Playing *with your partner* is a gameplay advantage. The tone is fun, humor, complicity and friendly competition. **Game performance is never presented as a measure of the relationship** (stated on the welcome and competition pages).

## §3 Accounts and duo

✅
- Each user has their own account, avatar, stats and progression.
- Pairing works by link, QR code or code, and both partners consent.
- The duo space holds the duo's name and emblem, shared level and XP, shared étincelles (DuoCoins), history, trophies, coop and versus stats, shared inventory, shared world, private chat, invitations and ongoing games.
- Dissociation is available, along with account deletion and data export. The rules for shared items are in ARCHITECTURE §6.

⏳ Same-device local mode.

## §4 Multiplayer modes

| Mode | Status |
|---|---|
| 1 vs 1 | ✅ Choc des couleurs, Ordres secrets |
| 2 vs environment | ✅ Guide-moi, Enquête à deux |
| Realtime | ✅ |
| Asynchronous | ✅ Ordres secrets, Enquête à deux |
| 2 vs 2, tournaments | ⏳ Phase 3 (the architecture is ready: modes are part of the manifest) |
| Solo training | ⏳ |

Each game sheet shows its duration, difficulty, mode and start requirements.

## §5–8 Universes and games

| Universe | Game | Status |
|---|---|---|
| Paradox | **Guide-moi** | ✅ seeded maze, walker sees radius 2, guide sees everything and places pings, shifting walls, patrolling sentinels, crystals, 3 lives |
| Paradox | Time Breakers, The Other Side, Escape Protocol, One Body Two Minds | ⏳ |
| Love Wars | **Ordres secrets** | ✅ 7×7 grid, 3 units each, secret simultaneous orders, bump, dodge and defend rules, relic scoring, replay |
| Love Wars | Two Kingdoms, Market Madness, Territory, Reverse Chess | ⏳ |
| Duo Arena | **Choc des couleurs** | ✅ realtime painting duel, bombs and freezes, half-time Joker |
| Duo Arena | other mini-games, Duo Olympics | ⏳ |
| Secret Life | **Enquête à deux**, case "L'affaire du phare de Kerbrume" | ✅ 2 chapters, separate dossiers per role, shared board, 2 shares per player, both players must agree on an answer, hints, epilogue |
| Secret Life | Undercover, The Mole, Parallel Lives, Mystery Box | ⏳ Real-life missions will always be optional and safe, with no mandatory geolocation, and must never encourage surveillance of the partner. |

## §9 Duo World

✅
- An island grid with nature, decorations and buildings.
- Objects can be placed, moved and stored (50% refund).
- Duo level gates some items, and unique buildings can only be built once.
- Three island styles.
- Live sync between both accounts.
- Joint project: the **Observatory** needs materials from all four universes and a contribution from each partner.

Nothing punishes inactivity.

⏳ House interiors, pets, rare items, new islands.

## §10 Cross-cutting mechanics

| Mechanic | Status |
|---|---|
| Rivalry Meter (wins, draws, revenges, streak) | ✅ |
| Duo Legacy (timeline) | ✅ |
| Game Roulette (time × mood) | ✅ |
| Joker | 🟡 Choc des couleurs |
| Duo Fusion, Portal Events, Surprise Mode, Create Your Own Game | ⏳ |

## §11 Progression & economy

✅
- Three progressions: individual XP and level, duo XP and level, and competitive stats (rivalry and records). A ranked ladder comes in Phase 3.
- Shared étincelles (DuoCoins) and four materials (one per universe).
- 9 original trophies.

There are no purchases, no pay-to-win and no paid random rewards.

## §12 UX

✅
- Onboarding: concept, account, avatar, invitation, duo identity, world, first guided game.
- Home: partner presence, play now, invitations, ongoing games, recommendations, duo progress, world, trophies.
- Catalog with filters, and game sheets.
- Lobby, in-game interface (score, objectives, timer, connection, reactions, chat, pause and reconnection), results (stats, highlights, rewards, rematch).
- World, competitions, duo space, profile and settings.
- Five-tab navigation, mobile-first, desktop rail.

Visual identity: deep indigo with violet, blue and coral; no heart or pink clichés.

## §13 AI

⏳ No AI in the MVP, by design. The competitive and coop rules are deterministic, and the Enquête à deux case is hand-written. AI integration and its safeguards are planned for Phase 2 (see the roadmap).

## §17 Notifications & presence

✅ In-app notifications by type (invitations, your turn, world, game finished, trophies, partner online), each opt-in. Presence can be hidden. No guilt-trip messages.

⏳ Push notifications, frequency and quiet hours (the preference fields exist).

## §18 Business model

⏳ Not started, by design: there is no payment before product validation. The planned model is one subscription for both partners, with cosmetics only.
