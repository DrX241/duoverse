import type { z } from "zod";

/** Stable user id of a participant (server-side user id). */
export type PlayerId = string;

export type UniverseId = "paradox" | "love-wars" | "duo-arena" | "secret-life";

/** How the two players relate to each other in a game. */
export type Relation = "coop" | "versus";

/**
 * Timing model:
 * - `realtime`: server runs a fixed tick loop while both players are connected.
 * - `turn-based`: event driven, state only changes on actions. Can be played asynchronously.
 */
export type Timing = "realtime" | "turn-based";

/** Multiplayer modes a game supports (see PRODUCT_SPEC §4). */
export type GameModeId = "duo-realtime" | "duo-async" | "local" | "solo-training" | "2v2";

export type GameCategory =
  | "coop"
  | "competition"
  | "strategy"
  | "arcade"
  | "adventure"
  | "reflection"
  | "quick"
  | "async";

/** Materials earned in games, needed for cross-universe Duo World projects. */
export type MaterialId = "chrono_shard" | "strategy_seal" | "arena_token" | "clue_fragment";

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
}

export interface GameManifest {
  /** Unique, stable identifier (kebab-case). */
  id: string;
  /** Semver of the rules. Persisted with every session so old sessions keep their rules. */
  version: string;
  universe: UniverseId;
  name: string;
  tagline: string;
  description: string;
  rules: string[];
  /** Estimated duration in minutes [min, max]. */
  durationMinutes: [number, number];
  difficulty: 1 | 2 | 3;
  players: { min: number; max: number };
  relation: Relation;
  timing: Timing;
  modes: GameModeId[];
  categories: GameCategory[];
  /** Asymmetric roles. Empty for symmetric games. */
  roles: RoleDefinition[];
  /** Human readable conditions to start. */
  startRequirements: string[];
  /** Material rewarded by this game. */
  material: MaterialId;
  /** Accent color used by the UI (CSS color). */
  accent: string;
}

export interface PlayerSeat {
  playerId: PlayerId;
  /** Seat index: 0 or 1. */
  seat: number;
  /** Role id (from manifest.roles) or "player" for symmetric games. */
  role: string;
  displayName: string;
}

export interface SetupContext<C> {
  seats: PlayerSeat[];
  seed: number;
  config: C;
  /** Server time in ms. */
  now: number;
}

export interface ActionContext {
  /** Server time in ms. */
  now: number;
}

/** Event emitted by the rules, broadcast to the players (after visibility filtering). */
export interface GameEvent {
  type: string;
  /** If set, only these players receive the event. */
  to?: PlayerId[];
  payload?: Record<string, unknown>;
}

export type ActionResult<S> =
  | { ok: true; state: S; events?: GameEvent[] }
  | { ok: false; error: string };

export interface Outcome {
  relation: Relation;
  /** versus: winner id, or null for a draw. coop: undefined. */
  winnerId?: PlayerId | null;
  /** coop: whether the team succeeded. */
  success?: boolean;
  /** Individual scores (always set for both players). */
  scores: Record<PlayerId, number>;
  /** Human readable reason, e.g. "Tous les cristaux récupérés". */
  reason: string;
  /** Notable moments shown on the results screen. */
  highlights: string[];
  /** Player who abandoned, if any. */
  forfeitedBy?: PlayerId;
  /** Free-form numeric stats for history / records. */
  stats: Record<string, number>;
}

/**
 * A game module. All functions MUST be pure and deterministic given (state, inputs, ctx):
 * randomness comes only from the seeded RNG stored in the state.
 */
export interface GameDefinition<S = any, A = any, C = any, V = any> {
  manifest: GameManifest;
  configSchema: z.ZodType<C>;
  defaultConfig: C;
  /** Validates the *shape* of an incoming action. Rule validation happens in applyAction. */
  actionSchema: z.ZodType<A>;
  /** Assigns roles if players did not choose (deterministic). */
  setup(ctx: SetupContext<C>): S;
  applyAction(state: S, playerId: PlayerId, action: A, ctx: ActionContext): ActionResult<S>;
  /** Realtime games: tick interval in ms. */
  tickMs?: number;
  /** Realtime games: advance the simulation. */
  tick?(state: S, ctx: ActionContext): { state: S; events?: GameEvent[] };
  /**
   * The ONLY data sent to a client. Must strip anything this player is not allowed to know.
   * playerId may be null for spectators (not used in MVP).
   */
  getView(state: S, playerId: PlayerId): V;
  getOutcome(state: S): Outcome | null;
  /** Player abandons. Must make getOutcome() return a final outcome. */
  forfeit(state: S, playerId: PlayerId, ctx: ActionContext): S;
  /** Turn-based games: players expected to act now (used for "c'est ton tour" notifications). */
  awaiting?(state: S): PlayerId[];
  /** Realtime games: pause/resume when a player disconnects. */
  pause?(state: S, ctx: ActionContext): S;
  resume?(state: S, ctx: ActionContext): S;
}

export type AnyGameDefinition = GameDefinition<any, any, any, any>;
