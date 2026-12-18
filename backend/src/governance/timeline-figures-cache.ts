type Entry<T> = { value: Promise<T>; until: number };

/**
 * Short-lived cache of public timeline figures.
 *
 * Concurrent requests for one key share a single load. There is deliberately
 * no limit on distinct loads in flight: each load is a handful of gateway
 * reads bounded by their own timeouts, and the gateway enforces per-route
 * budgets itself. Rejecting here only turned crawler bursts into 503s on
 * timeline pages.
 */
export class TimelineFiguresCache<T> {
  // Settled values, oldest first; never more than `capacity` entries.
  private readonly entries = new Map<string, Entry<T>>();
  // Loads in progress. Removed when they settle, so they never hold capacity.
  private readonly pending = new Map<string, Promise<T>>();
  constructor(
    private readonly lifetimeMs = 60_000,
    private readonly capacity = 256,
  ) {}
  get size() {
    return this.entries.size + this.pending.size;
  }
  get(key: string, load: () => Promise<T>): Promise<T> {
    const inFlight = this.pending.get(key);
    if (inFlight !== undefined) return inFlight;
    const hit = this.entries.get(key);
    if (hit && Date.now() < hit.until) return hit.value;
    if (hit) this.entries.delete(key);
    const value = load();
    this.pending.set(key, value);
    void value.then(
      () => {
        this.pending.delete(key);
        this.entries.delete(key);
        this.entries.set(key, { value, until: Date.now() + this.lifetimeMs });
        this.evict();
      },
      () => {
        // Failures are never cached.
        this.pending.delete(key);
      },
    );
    return value;
  }
  private evict() {
    const now = Date.now();
    for (const [id, entry] of this.entries) {
      if (now >= entry.until) this.entries.delete(id);
    }
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }
}
