# Game SDK

Each game is a self-contained module in `packages/engine/src/games/<id>/`. It contains pure, deterministic TypeScript with no I/O, timers or `Math.random`. The platform runs it on the server, persists its state, filters its views and grants rewards. The game module never touches the network or the database.

## The contract

`packages/engine/src/sdk/types.ts`:

```ts
interface GameDefinition<State, Action, Config, View> {
  manifest: GameManifest;            // id, version, universe, rules, duration, difficulty, modes, roles, material…
  configSchema: ZodType<Config>;     // validated server-side (lobby config)
  defaultConfig: Config;
  actionSchema: ZodType<Action>;     // shape validation of every incoming action
  setup(ctx): State;                 // seats (with chosen roles), seed, config, now
  applyAction(state, playerId, action, ctx): { ok: true, state, events? } | { ok: false, error };
  tickMs?: number; tick?(state, ctx)  // realtime games only
  getView(state, playerId): View;    // THE ONLY thing a client ever receives
  getOutcome(state): Outcome | null; // non-null = finished
  forfeit(state, playerId, ctx): State;
  awaiting?(state): PlayerId[];      // turn-based: who must act (drives "c'est ton tour")
  pause?/resume?(state, ctx): State; // realtime: called on disconnect / reconnect
}
```

## Rules for a correct game

1. **Purity and determinism.**
   - Never mutate the input state: use `clone()` from the SDK.
   - Randomness only comes from `createRng(seed)`. Save `rng.state` back into the state.
   - Time only comes from `ctx.now`.
   - Same seed + same inputs ⇒ same result. Test it.
2. **JSON-serializable state:** no `Map`, `Set`, class instances or `Date`. The state is stored as JSONB and replayed.
3. **Information hiding lives in `getView`.**
   - Anything a player must not know (the opponent's orders, the partner's documents, the full map for a blind role, the solution, the RNG) must be absent from their view, not merely hidden by CSS.
   - Write a test that `JSON.stringify`s the view and asserts that the secrets are absent.
4. **Game clock for realtime games.**
   - Advance an internal `clock` by `min(now - lastTickAt, 500)` in `tick`.
   - Skip the advance when `paused`.
   - Compute all timings from that clock. Pause and resume then work for free.
5. **The server is authoritative.**
   - `applyAction` re-checks everything: whose turn it is, ranges, roles, rate.
   - French error messages are shown to the player as-is.
6. **Outcome.**
   - `relation: "versus"` sets `winnerId` (`null` for a draw). `relation: "coop"` sets `success`.
   - Always provide a score for both players, plus `reason`, `highlights` and numeric `stats` (used for records and trophies).
   - Never use an LLM or any non-deterministic process to decide a winner.

## Adding a game: checklist

1. Create `packages/engine/src/games/<id>/index.ts` that exports the `GameDefinition`, plus `<id>.test.ts`.
2. Register it in `packages/engine/src/registry.ts`.
   - The contract tests in `registry.test.ts` then run automatically: manifest sanity, serializability, no `rng` in views, forfeit.
   - The server syncs the manifest to the `Game` table at the next boot, and the game appears in the catalog.
3. Optionally export a namespace from `packages/engine/src/index.ts` for UI types.
4. Create `apps/web/src/games/<id>/Board.tsx`, a component implementing `BoardProps<View>` (`apps/web/src/games/types.ts`), and add it to `BOARDS` in `apps/web/src/games/registry.tsx`.
   - The board renders the view and calls `sendAction`. Lobby, roles, ready state, countdown, pause, reconnection, chat, reactions, forfeit, results and rewards are provided by the platform.
5. If the game introduces a new reward material or a new trophy, add it to `world/catalog.ts` or `achievements.ts`.

No change to the server is needed.

## Reference games

| Game | Shows |
|---|---|
| `color-clash` | realtime tick loop, power-ups, Joker rule change, pause/resume |
| `blind-and-guide` | asymmetric roles, radius-limited view, evolving map, coop outcome |
| `hidden-orders` | simultaneous secret orders, turn-based async, `awaiting`, resolution replay |
| `detective-agency` | narrative content kept out of the state, per-role documents, agreement mechanic (both must propose the same answer), hints |

## Rewards

`computeRewards(manifest, outcome)` in `sdk/rewards.ts` is a pure table:
- coop success pays more than failure;
- in versus games the winner earns more individual XP, but the shared étincelles (DuoCoins) are the same whatever the result, so competition never hurts the shared space;
- the player who forfeits earns nothing.

The server applies the result exactly once (see ARCHITECTURE §5).
