# DUOVERSE

**Two players. Infinite possibilities.**

Published by **MIET**.

DUOVERSE is a web/mobile (PWA) gaming platform for two people, whether they live together or apart. Each player has their own account and device, and both join the same authoritative multiplayer session.

> Status: **Phase 1 MVP.** The four MVP games can be played between two real accounts. See the status table below and [ROADMAP.md](ROADMAP.md). Everything not yet built is labelled "Bientôt" in the UI and in the docs.

## Contents

| Path | What |
|---|---|
| [packages/engine](packages/engine) | Game SDK + the 4 games (pure, deterministic TypeScript), world catalog, trophies, socket protocol. Shared by server and web. |
| [apps/server](apps/server) | API + realtime server: Fastify, Socket.IO, Prisma/PostgreSQL. Authoritative for every action, score and reward. |
| [apps/web](apps/web) | Next.js 15 (App Router) + Tailwind v4 web app, mobile-first, installable as a PWA. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical choices, data model, realtime protocol, security, scaling. |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | Product vision and implementation status of each spec section. |
| [GAME_SDK.md](GAME_SDK.md) | How to write and plug in a new game. |
| [ROADMAP.md](ROADMAP.md) | Phases 1 to 4, and what is left. |
| [DEPLOY.md](DEPLOY.md) | Free deployment guide (Neon + Render + Vercel + GitHub), in French. |

## Requirements

- Node.js ≥ 20.11 (developed on 22), pnpm 10 (`corepack enable`)
- Docker (for PostgreSQL), or a PostgreSQL 16 instance of your own

## Quick start (development)

```bash
cp .env.example .env          # defaults work with the docker compose database
pnpm install
pnpm db:up                    # PostgreSQL in Docker (host port 5433), also creates duoverse_test
pnpm db:migrate               # apply migrations
pnpm --filter @duoverse/server db:generate
pnpm db:seed                  # optional: demo duo
pnpm dev                      # API on :4000 + web on :3000
```

Open http://localhost:3000.

**Demo accounts** (from `pnpm db:seed`, dev only): `alice@duoverse.dev` and `bob@duoverse.dev`, password `duoverse123`. They are already paired. To play, open one in a normal window and the other in a private window or another browser.

**Testing on a phone:** the web server listens on `0.0.0.0`. Open `http://<your-computer-LAN-IP>:3000` on the phone. The socket connects to `<same host>:4000` automatically. CORS allows private LAN origins in development only.

## Tests

```bash
pnpm test:engine    # 76 unit tests: rules, determinism, information hiding, contract of every game
pnpm test:server    # 16 integration tests against the real duoverse_test database + real Socket.IO clients
pnpm test:e2e       # Playwright: 2 users in 2 browser contexts (desktop) + smartphone viewport
pnpm typecheck
```

The e2e suite starts its own API (port 4100, test DB) and Next dev server (port 3100), so it can run alongside `pnpm dev`. The first run needs `pnpm --filter @duoverse/web exec playwright install chromium`.

## Docker (full stack)

```bash
SESSION_SECRET=$(openssl rand -hex 32) docker compose --profile app up --build
```

This runs postgres, the server (applies migrations on start) and the web app (Next standalone). The web image bakes `API_INTERNAL_URL` and `NEXT_PUBLIC_SOCKET_URL` in at build time; see `apps/web/Dockerfile`. In production, put both services behind one HTTPS reverse proxy, set `COOKIE_SECURE=true` and use your real domain in `WEB_ORIGIN`.

## Environment variables

All variables are documented in [.env.example](.env.example). The server validates them at startup (`apps/server/src/config.ts`) and refuses to start with an invalid configuration. In production it also refuses a `SESSION_SECRET` shorter than 32 characters.

## MVP acceptance criteria (spec §21)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | Two distinct users create accounts | ✅ | e2e `critical-paths`, server `auth-duo.test` |
| 2 | Pairing by code or link (+ QR) | ✅ | e2e, server tests |
| 3 | Shared duo space | ✅ | `/duo`, e2e |
| 4 | Invite each other into a lobby | ✅ | notifications + "Invitations reçues", e2e |
| 5 | The 4 MVP games are really playable | ✅ | e2e plays each game with two users. A *complete* run of each game to victory is covered by the engine tests, not by the browser tests. |
| 6 | Each player only receives what their role allows | ✅ | server-side `getView` filtering, tested per game (engine) and over the network (server tests) |
| 7 | Realtime actions synchronized | ✅ | server test (Choc des couleurs seen moving by the other socket), e2e |
| 8 | Async game resumes after closing the app | ✅ | server test (survives a full server restart), e2e (page closed, then reopened) |
| 9 | Reconnection restores an active game | ✅ | server test (pause → reconnect → same clock), e2e reload |
| 10 | Results computed & validated server-side | ✅ | engine outcomes, `grantSessionRewards` |
| 11 | Rewards granted only once | ✅ | idempotency ledger. The test fires concurrent double grants. |
| 12 | étincelles (DuoCoins) customize the world | ✅ | server test + e2e |
| 13 | World synced between both accounts | ✅ | `world:updated` event, e2e |
| 14 | Works on smartphone and desktop | ✅ | e2e `mobile.spec` (Pixel 7: no horizontal scroll, touch D-pad) |
| 15 | Critical paths covered by automated tests | ✅ | 76 engine + 16 server + 3 e2e tests |

## Known limitations (honest list)

- **Single server instance.** Presence and live sessions are held in memory. Horizontal scaling needs the Redis adapter (ARCHITECTURE §Scaling).
- **Realtime games** snapshot their state every 2 s. After a server crash, up to 2 s of play can be lost, and the game resumes paused. Turn-based games lose nothing because each action is committed before it is broadcast.
- **Not built yet:** solo training, same-device local mode, 2v2/matchmaking/tournaments/seasons, push notifications, quiet hours, AI features, premium/payments, voice chat. These are visible as "Bientôt" in the UI.
- **i18n:** French is complete. The English dictionary only covers navigation and common strings, and the game texts (manifests and detective case) are French only.
- **Visuals:** avatars and world items use emoji glyphs and CSS. Original illustrations are planned.
- **Ordres secrets board:** not rotated for seat B (B's units start at the top).
