/**
 * In-memory presence (single instance). For horizontal scaling this moves to
 * Redis (see ARCHITECTURE.md §Scaling) — the interface stays the same.
 */
export class Presence {
  private sockets = new Map<string, Set<string>>();
  private sessionOf = new Map<string, string | null>();

  /** Returns true if the user just came online. */
  connect(userId: string, socketId: string): boolean {
    let set = this.sockets.get(userId);
    const first = !set || set.size === 0;
    if (!set) this.sockets.set(userId, (set = new Set()));
    set.add(socketId);
    return first;
  }

  /** Returns true if the user just went offline. */
  disconnect(userId: string, socketId: string): boolean {
    const set = this.sockets.get(userId);
    if (!set) return false;
    set.delete(socketId);
    if (set.size === 0) {
      this.sockets.delete(userId);
      this.sessionOf.delete(userId);
      return true;
    }
    return false;
  }

  isOnline(userId: string): boolean {
    return (this.sockets.get(userId)?.size ?? 0) > 0;
  }

  setSession(userId: string, sessionId: string | null) {
    this.sessionOf.set(userId, sessionId);
  }

  sessionFor(userId: string): string | null {
    return this.sessionOf.get(userId) ?? null;
  }
}
