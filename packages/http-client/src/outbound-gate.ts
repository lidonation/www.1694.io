export interface OutboundLimits {
  /** Calls that may run at the same time. */
  maxConcurrent: number;
  /** Calls that may wait for a slot; one more is refused at once. */
  maxWaiting: number;
  maxWaitMs: number;
  /** Upper bound for the timeout of each call, whatever the caller asked for. */
  timeoutMs: number;
}

/**
 * No slot came free in time. Shaped like a 503 from the upstream, because
 * callers and axios read `response`; its Retry-After stops them from retrying.
 */
export class OutboundBusyError extends Error {
  readonly status = 503;
  readonly response = {
    status: 503,
    data: '',
    headers: { 'retry-after': '1' },
  };
  constructor() {
    super('Too many outbound calls at once');
  }
}

/** Caps how many outbound calls one process makes at the same time. */
export class OutboundGate {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly limits: OutboundLimits) {}

  get timeoutMs(): number {
    return this.limits.timeoutMs;
  }

  async run<T>(call: () => Promise<T>): Promise<T> {
    await this.enter();
    try {
      return await call();
    } finally {
      // A waiting call takes over the slot, so the count stays the same.
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }

  private enter(): Promise<void> {
    if (this.active < this.limits.maxConcurrent) {
      this.active++;
      return Promise.resolve();
    }
    if (this.waiting.length >= this.limits.maxWaiting)
      return Promise.reject(new OutboundBusyError());
    return new Promise((resolve, reject) => {
      const start = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(start), 1);
        reject(new OutboundBusyError());
      }, this.limits.maxWaitMs);
      this.waiting.push(start);
    });
  }
}
