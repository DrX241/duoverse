import type { GameEvent, LobbyMember } from "@duoverse/engine";

/**
 * Contract between the platform and a game's React board.
 * A board only renders `view` (already filtered by the server for this player)
 * and sends actions; it never computes results itself.
 */
export interface BoardProps<V> {
  view: V;
  me: { userId: string; seat: number; role: string | null };
  members: LobbyMember[];
  sendAction: (action: unknown) => Promise<unknown>;
  /** Last action rejected by the server (French message), if any. */
  actionError: string | null;
  clearActionError: () => void;
  /** Latest batch of game events (e.g. power-ups, wildcard), already filtered for this player. */
  events: GameEvent[];
  paused: boolean;
  /** Estimated server time in ms. */
  serverNow: () => number;
}
