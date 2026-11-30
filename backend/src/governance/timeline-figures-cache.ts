import { ServiceUnavailableException } from '@nestjs/common';

type Entry<T> = { value: Promise<T>; until: number; pending: boolean };
export class TimelineFiguresCache<T> {
  private readonly entries = new Map<string, Entry<T>>();
  constructor(
    private readonly lifetimeMs = 60_000,
    private readonly capacity = 256,
    private readonly maxPending = 8,
  ) {}
  get size() {
    return this.entries.size;
  }
  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && (hit.pending || Date.now() < hit.until)) return hit.value;
    if (hit) this.entries.delete(key);
    for (const [id, entry] of this.entries) {
      if (!entry.pending && Date.now() >= entry.until) this.entries.delete(id);
    }
    if (
      [...this.entries.values()].filter((entry) => entry.pending).length >=
      this.maxPending
    )
      return Promise.reject(
        new ServiceUnavailableException('Figures are busy; retry shortly'),
      );
    if (this.entries.size >= this.capacity) {
      const evict = [...this.entries].find(([, entry]) => !entry.pending);
      if (!evict)
        return Promise.reject(
          new ServiceUnavailableException('Figures are busy; retry shortly'),
        );
      this.entries.delete(evict[0]);
    }
    const entry: Entry<T> = { value: load(), until: Infinity, pending: true };
    this.entries.set(key, entry);
    void entry.value.then(
      () => {
        entry.pending = false;
        entry.until = Date.now() + this.lifetimeMs;
      },
      () => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      },
    );
    return entry.value;
  }
}
