# Roadmap

Legend: ✅ done and tested · 🟡 partial · ⏳ not started (shown as "Bientôt" in the UI when visible)

## Phase 1: foundation and functional MVP (current)

| Item | Status | Notes |
|---|---|---|
| Authentication (register, login, logout, sessions) | ✅ | scrypt + opaque session cookie |
| Individual profiles & avatar editor | ✅ | emoji glyph, colors, frame |
| Pairing by code / link / QR, mutual consent | ✅ | |
| Dissociation, account deletion, data export | ✅ | anonymization policy, ARCHITECTURE §6 |
| Online presence (can be hidden) | ✅ | |
| Dashboard, catalog with filters, game sheets | ✅ | |
| Multiplayer lobby (roles, ready, countdown, config) | 🟡 | The server supports host config changes; there is no config UI yet (default durations are used). |
| Session infrastructure, sync, reconnection, forfeit | ✅ | |
| Text chat + in-game reactions | ✅ | |
| Game invitations & notifications (in-app) | ✅ | |
| Results, XP (individual + duo), étincelles (DuoCoins), materials, idempotent rewards | ✅ | |
| Trophies (9) & Duo Legacy timeline | ✅ | |
| Rivalry Meter, records, history | ✅ | |
| Game Roulette (time + mood) | ✅ | deterministic |
| Duo World v1: island, build/move/store, live sync, joint projects | ✅ | Observatory needs materials from all four universes and both partners |
| Games: Guide-moi, Ordres secrets, Choc des couleurs, Enquête à deux (1 hand-written case) | ✅ | |
| Joker mechanic | 🟡 | in Choc des couleurs only |
| PWA install | 🟡 | manifest + service worker; no offline mode, no push |
| i18n | 🟡 | French complete; English covers the shell only |
| Docker, CI, migrations, seed, tests | ✅ | CI workflow written but not yet run on GitHub |

## Phase 2: enrichment

- More mini-games (Crazy Kitchen, Draw & Guess, Split Screen, Quantum Pong…) and more Paradox / Secret Life games (Time Breakers, The Other Side, Escape Protocol, Undercover, Mystery Box, Parallel Lives).
- More detective cases and campaigns. Case content moves into versioned data files.
- Solo training (bots or tutorials) and same-device local mode.
- Web push notifications with quiet hours (the preferences fields already exist).
- World: house interiors, pets, new islands, more styles.
- Surprise Mode, Duo Fusion abilities and Portal Events between universes.
- **First AI integration** with these safeguards:
  - opt-in consent (`aiConsent`);
  - structured JSON outputs validated by zod;
  - hand-written fallback scenarios;
  - per-duo quotas;
  - moderation of generated content;
  - never sending private messages or photos without consent.
  - AI is never used to decide a competitive result.
- Monitoring (OpenTelemetry, metrics, alerting), performance work, and full extraction of English strings.

## Phase 3: social competition

- Friends list, 2v2 matchmaking (Redis queue, rating, latency-aware), tournaments, seasons and rankings, kept independent of purchases.
- Community events, moderation tools, voice chat (WebRTC, with explicit permissions).
- DUOVERSE Plus: one subscription covering both partners, cosmetics only, never a competitive advantage, and no paid random rewards. No real payment before product validation.
- Horizontal scaling (ARCHITECTURE §8).

## Phase 4: community platform

- Rules, level and scenario editor (Create Your Own Game), built on the Game SDK contract.
- Private or moderated public publishing, creator ecosystem.
- Native mobile apps if the PWA proves insufficient.
