import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import type Redis from 'ioredis';
import {
  disputeClient,
  disputeClientBucket,
} from '../entity-disputes/dispute-client';
import { countInWindow } from './fixed-window';

export interface LimitWindow {
  name: string;
  requests: number;
  seconds: number;
}

/** One window after this request was counted. */
export interface WindowUse {
  name: string;
  left: number;
  secondsLeft: number;
}

export interface ClientUse {
  /** Seconds until the client may try again, or 0 when this request may go on. */
  wait: number;
  /** The windows that were counted: none after the one that is full. */
  windows: WindowUse[];
}

export interface ClientLimiterOptions {
  /** Start of every key. */
  prefix: string;
  /** A request that a window refuses does not count in the ones after it. */
  windows: readonly LimitWindow[];
  /** Keys the hash of an address. */
  secret: string;
  /** The hops whose `X-Forwarded-For` tells one client from another. */
  trustedProxies?: string;
}

/** Limits for each client address, shared by every pod. */
export class ClientLimiter {
  constructor(
    private readonly redis: Pick<Redis, 'eval'>,
    private readonly options: ClientLimiterOptions,
  ) {}

  /**
   * Counts this request. Rejects when that cannot be done. The address is only
   * kept as a keyed hash, until the window ends.
   */
  async count(req: Pick<Request, 'headers' | 'socket'>): Promise<ClientUse> {
    const { prefix, windows, secret, trustedProxies } = this.options;
    const client = disputeClientBucket(disputeClient(req, trustedProxies));
    const used: WindowUse[] = [];
    for (const { name, requests, seconds } of windows) {
      const hash = createHmac('sha256', secret)
        .update(`${prefix}:${name}:${client}`)
        .digest('hex');
      const { count, secondsLeft } = await countInWindow(
        this.redis,
        `${prefix}:${name}:${hash}`,
        seconds * 1000,
      );
      used.push({ name, left: Math.max(requests - count, 0), secondsLeft });
      if (count > requests) return { wait: secondsLeft, windows: used };
    }
    return { wait: 0, windows: used };
  }
}
