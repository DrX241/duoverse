# Architecture

## 1. Overview

A modular monolith in a pnpm monorepo:

```
            ┌──────────── browser / PWA (each player on their own device) ────────────┐
            │  Next.js app (apps/web)                                                  │
            │   REST  /api/*  ── same-origin, proxied by Next ──┐                       │
            │   Socket.IO  ── ticket auth ──────────────────────┼──┐                    │
            └───────────────────────────────────────────────────┼──┼────────────────────┘
                                                                ▼  ▼
                         apps/server — Fastify + Socket.IO (one Node process)
            ┌──────────────────────────────────────────────────────────────────────────┐
            │ modules: auth · me · duo · chat · world · notifications                  │
            │ games:   SessionManager (authoritative runtime) · rewards · routes       │
            │ realtime: presence · socket handlers                                     │
            └──────────────┬──────────────────────────────────────────┬────────────────┘
                           │ imports                                  │ Prisma
                           ▼                                          ▼
              packages/engine (pure TS)                         PostgreSQL 16
              SDK · 4 games · world catalog · trophies · protocol
```

`packages/engine` has no I/O. Both the server, which runs the rules, and the web app, which reads manifests and types, import it, so client and server can never disagree on catalog data or types.

## 2. Choices and deviations from the suggested stack

| Spec suggestion | Choice | Why |
|---|---|---|
| NestJS | **Fastify** with plain modules and manual dependency injection (`AppContext`) | The spec allows "an equivalent server architecture". Fastify is fast, has very little boilerplate and fits a modular monolith. Each module (`modules/*.ts`, `games/*`) only exposes route registration plus services. Moving to NestJS later would mostly be mechanical. |
| Socket.IO | Socket.IO 4 | Rooms, acks, automatic reconnection, long-polling fallback. |
| Prisma + PostgreSQL | Prisma 6 + PostgreSQL 16 | Prisma 7/8 change the CLI and migration workflow; version 6 is stable and well known. |
| Redis | **Not used in the MVP** | Single instance: presence and live sessions are in memory. The interfaces (`Presence`, `SessionManager`) are the seams where Redis plugs in (see §8). Adding an unused component would go against "no premature complexity". |
| Phaser | **Not used** | The 4 MVP games are grid-based. React plus CSS grid renders them at the required rate (about 7 updates/s) with better accessibility (real buttons, ARIA grids). Phaser can be added per game later, since a board is just a React component. |
| Framer Motion | CSS animations | The motion needs are small (one signature orbit animation plus feedback). CSS keeps the bundle small and respects `prefers-reduced-motion` globally. |
| Auth | Own implementation: scrypt password hashes + opaque session tokens (only their sha256 is stored) in an httpOnly cookie | No third-party provider is needed for the MVP; see §6. |
| Object storage | Not needed yet | No user uploads in the MVP (photo missions are Phase 2+). |

## 3. Game runtime (server-authoritative)

`apps/server/src/games/session-manager.ts`

- **Lifecycle:** `LOBBY → (countdown) → ACTIVE ⇄ PAUSED → FINISHED`, or `CANCELLED`.
- **Lobby:** both duo members are participants. Roles can be chosen (picking the other player's role swaps the two), each player toggles ready, and the host can change the configuration.
  - Realtime games need both players connected, then run a 3 s countdown.
  - Turn-based games start as soon as both have been ready, even at different moments (async consent).
- **Serialization:** every mutation of a session (action, tick, join, ready, forfeit) goes through a per-session promise queue, so there are no interleavings.
- **Actions:**
  1. Membership check.
  2. Deduplication on `(user, clientActionId)`, in memory plus a DB unique constraint.
  3. Token-bucket rate limit (15 actions/s, burst 30).
  4. Zod schema check.
  5. `def.applyAction`, which applies the rules.
  6. Persist, then broadcast.
- **Persistence:**
  - Turn-based: the action and the new state are committed in one transaction **before** broadcasting, so closing every client or restarting the server loses nothing (tested).
  - Realtime: a tick loop (`def.tickMs`); state and action log are flushed every 2 s and on pause or end.
- **Views:** each client receives only `def.getView(state, itsUserId)` through a per-user room (`session:<id>:user:<uid>`). Secret information is never sent, as opposed to being hidden in the UI. Events can also be addressed (`to`).
- **Disconnection:**
  - Realtime: the game pauses (`def.pause`). If the player is not back within `RECONNECT_GRACE_MS` (60 s), it counts as their abandon.
  - Reconnection: the client re-joins automatically after any socket reconnect and receives the full current view.
- **Restart recovery:** at boot, ACTIVE realtime sessions become PAUSED. Sessions are loaded lazily from the DB on the first join.
- **End of game:** `getOutcome` → `grantSessionRewards`, one transaction protected by an idempotency ledger (§5).

## 4. Realtime protocol

Defined in `packages/engine/src/protocol.ts`. Client → server events always carry an ack `{ ok, data | error }`.

| Client → server | Payload |
|---|---|
| `session:join` / `session:leave` | `{ sessionId }`. Join returns the snapshot. |
| `session:setRole`, `session:ready`, `session:config` | lobby |
| `session:action` | `{ sessionId, clientActionId, action }` |
| `session:forfeit`, `session:reaction` | |
| `chat:send`, `chat:typing` | |

| Server → client | |
|---|---|
| `session:state` | `SessionSnapshot` (versioned; the client ignores older versions) |
| `session:event` | filtered game events (power-ups, wildcard…) |
| `chat:message`, `chat:typing`, `presence`, `notification`, `world:updated`, `duo:updated` | |

**Socket authentication:** the client fetches `GET /api/auth/ticket` (an HMAC-signed `{uid, exp}` valid for 60 s) on **every** (re)connection and sends it in the handshake. This works across ports and domains and on a LAN, without sharing cookies with the socket origin.

## 5. Data model

Schema: `apps/server/prisma/schema.prisma`. Migrations: `apps/server/prisma/migrations`.

| Spec entity | Implementation |
|---|---|
| User, UserProfile, Avatar, UserPreferences, PrivacySettings | 1:1 tables, cascade-deleted with the user |
| Duo, DuoMembership, DuoInvitation | `DuoMembership.active` with a **partial unique index**: one active duo per user |
| Game, GameVersion, GameMode | `Game` (manifest JSON synced from the engine at boot). The version and mode are stored on each `GameSession`, so old sessions keep their rules. |
| GameSession, GameParticipant, GameState, GameAction, GameResult | `GameAction` is unique on `(sessionId, clientActionId)`. `GameResult` is unique on `sessionId`. |
| Wallet, CurrencyTransaction | DB `CHECK (coins >= 0)`. Transactions have a unique `idempotencyKey`. |
| Inventory, InventoryItem | `InventoryItem(duoId, itemId)` unique, `CHECK (quantity >= 0)`. "Inventory" is the set of a duo's rows. |
| DuoWorld, WorldBuilding, WorldDecoration | `DuoWorld` (version counter) + `WorldPlacement` (buildings, decorations and nature, distinguished by catalog kind) + `WorldProject` (joint projects) |
| Achievement, DuoAchievement | unique `(duoId, achievementId)`. *UserAchievement: not needed yet (all trophies are duo trophies).* |
| Message, Notification | indexed by `(duoId, createdAt)` / `(userId, readAt, createdAt)` |
| — | `AuthSession`, `RewardGrant` (idempotency ledger), `LegacyEntry` (Duo Legacy timeline) |
| MatchmakingQueue, Tournament(Match), Season, Ranking, Quest(Progress), Story(Chapter/Decision), Subscription | **Not created yet.** They arrive with their features (Phases 2–3) so that no unused tables are shipped. |

**Idempotent rewards:**
- `grantSessionRewards` writes `RewardGrant(idempotencyKey="session:<id>")` in the **same transaction** as the result, the XP, the coins, the materials and the legacy entry.
- A second call, whether a retry, a concurrent finish or a replay, fails on the unique key and returns the stored grant.
- A test fires concurrent grants on the same session and checks that exactly one is applied.

**Spending:**
- Wallet and material debits are conditional updates (`WHERE coins >= cost`).
- World mutations take a row lock on `DuoWorld` (`SELECT … FOR UPDATE`) so that two partners building at the same moment cannot overlap.

## 6. Security & privacy

- **Passwords:** scrypt (N=16384) with a per-user salt; constant-time comparison.
- **Sessions:** a random 256-bit token in an httpOnly, SameSite=Lax cookie (Secure in production). Only its sha256 is stored, with a 30-day expiry. Logout deletes the row.
- **Authorization:** `requireDuo` is checked server-side on every duo resource. Session membership is checked on every socket operation. There are no client-trusted ids.
- **Validation:** zod on every body and socket payload; the body limit is 256 KB.
- **Rate limits:** auth routes are limited to 20/min/IP. Chat allows 15 messages per 10 s. Game actions use a token bucket.
- **CORS:** the configured origins only. Private LAN origins are allowed in development only.
- **Redirects:** `?next=` only accepts same-site relative paths.
- **GDPR:**
  - Data export: `GET /api/me/export`.
  - Account deletion: password-confirmed. It dissolves the duo; messages and history are kept for the partner but anonymized (`SetNull`); a duo with no remaining member account is deleted entirely.
- **Presence** can be hidden (`PrivacySettings.showPresence`).
- **Notifications** are opt-in per type, and there are no guilt-trip notifications.
- **AI:** nothing is sent to any AI provider. `aiConsent` exists, defaults to false, and is reserved for Phase 2.

## 7. Frontend

- **App Router with client components.**
  - Data: SWR over the same-origin `/api`.
  - Realtime: `SocketProvider` (one socket per tab; it refreshes SWR caches on `duo:updated`, `world:updated`, `notification` and `presence`).
  - Sessions: `useGameSession(id)` handles join and rejoin, version ordering and commands.
- **Auth gate** (`Providers.tsx`): public pages are `/welcome`, `/login` and `/register`. Everything else requires a session.
- **Boards:** `apps/web/src/games/<id>/Board.tsx` implements `BoardProps<View>`. Boards are code-split (`next/dynamic`).
- **Design tokens** live in `globals.css` (`@theme`).
  - Seat A uses *ion* (violet) and seat B *ember* (coral); shared and coop elements use *tide* (blue).
  - Fonts: Unbounded for display text, Manrope for body text.
- **Accessibility:** visible focus, ARIA grids and labels on boards, and reduced motion respected globally.
- **Layout:** mobile-first. Bottom tab bar on mobile, left rail on desktop.
- **PWA:** manifest + minimal service worker (no offline gameplay: the server is authoritative).
- **i18n:** `lib/i18n.ts` dictionary (French reference, English partial).

## 8. Scaling path

1. Use the Socket.IO Redis adapter for cross-instance rooms, and move `Presence` to Redis (same interface).
2. Session affinity: route each session to one owner instance. A Redis lock `session:<id>:owner` held by the instance running the tick loop is enough; other instances forward actions.
3. Move rate limiting to Redis.
4. Add a matchmaking queue in Redis (sorted sets per game and bracket) when 2v2 arrives.

## 9. Observability & operations

- **Logs:** pino JSON logs through Fastify (`LOG_LEVEL`). Errors are logged with request ids.
- **Health:** `GET /api/health` is liveness only and never touches the database, so a scale-to-zero database such as Neon can suspend. `GET /api/health/db` also runs `SELECT 1`.
- **Migrations:** `prisma migrate deploy`, run automatically by the server container.
- **Backups:** not automated by this repository. Use managed PostgreSQL backups or `pg_dump` on a schedule. The `pgdata` volume holds the data in Docker setups.
- **Not set up yet:** monitoring with metrics and alerting (Phase 2: OpenTelemetry + Prometheus endpoint).
