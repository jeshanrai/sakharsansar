/**
 * A few rows are read on nearly every request and change a handful of times
 * a year: who has been removed from the team, the business years, staff
 * names. Each read is a round trip to Neon, paid before the request can do
 * its own work, so they are kept here for a short while.
 *
 * Writes in this process forget the entry at once. Another process (the
 * desktop app, which runs this same backend against the same database) sees
 * a change once its copy expires, at most TTL_MS later.
 */
export const TTL_MS = 30_000;

type Entry = { at: number; value: Promise<unknown> };
const entries = new Map<string, Entry>();

export function cached<T>(key: string, load: () => Promise<T>, ttl = TTL_MS): Promise<T> {
  const hit = entries.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as Promise<T>;
  // Concurrent callers share one load. A failed load is not kept.
  const value = load();
  entries.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (entries.get(key)?.value === value) entries.delete(key);
  });
  return value;
}

export function forget(key: string): void {
  entries.delete(key);
}
