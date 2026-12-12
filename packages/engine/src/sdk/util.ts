/**
 * Deep clone of a game state. Game states must be plain JSON-serializable data
 * (they are persisted as JSONB), so structuredClone is safe.
 */
export function clone<T>(value: T): T {
  return (globalThis as unknown as { structuredClone<U>(v: U): U }).structuredClone(value);
}
