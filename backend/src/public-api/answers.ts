import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { MemoryHttpCacheStore } from '../common/http/shared/http-cache';
import type { RouteDefinition } from './contract';

type Data = Record<string, unknown>;

const MAX_BYTES = 16 * 1024 * 1024;

export interface Answer {
  /** JSON, as it is sent. */
  body: string;
  etag: string;
  /** When this answer is too old to give, in milliseconds. */
  expires: number;
}

/** How long anyone may keep this answer. */
const secondsFor = ({ cacheSeconds, final }: RouteDefinition, answer: Data) =>
  final?.when(answer) ? final.cacheSeconds : cacheSeconds;

/**
 * Names the data. `updatedAt` is left out, because it moves with every block: with
 * it no record would ever count as unchanged. That is what makes the tag a weak one.
 */
function etagOf(answer: Data): string {
  const freshness = { ...(answer.freshness as Data), updatedAt: 0 };
  const hash = createHash('sha256').update(
    JSON.stringify({ ...answer, freshness }),
  );
  return `W/"${hash.digest('base64url').slice(0, 27)}"`;
}

/**
 * The answers of this pod, in limited memory. The same question is read from the
 * source once, however many ask it at the same time. A failure is never kept.
 */
@Injectable()
export class Answers {
  private readonly kept = new MemoryHttpCacheStore(() => Date.now(), MAX_BYTES);
  private readonly reading = new Map<string, Promise<Answer>>();

  async get(
    definition: RouteDefinition,
    input: object,
    read: () => Promise<Data>,
  ): Promise<Answer> {
    const key = `${definition.operationId} ${JSON.stringify(input)}`;
    const kept = await this.kept.get(key);
    if (kept)
      return {
        body: kept.body,
        etag: kept.headers.etag,
        expires: Number(kept.headers.expires),
      };
    const reading =
      this.reading.get(key) ??
      this.read(key, definition, read).finally(() => this.reading.delete(key));
    this.reading.set(key, reading);
    return reading;
  }

  private async read(
    key: string,
    definition: RouteDefinition,
    read: () => Promise<Data>,
  ): Promise<Answer> {
    const value = await read();
    const seconds = secondsFor(definition, value);
    const answer = {
      body: JSON.stringify(value),
      etag: etagOf(value),
      expires: Date.now() + seconds * 1000,
    };
    await this.kept.set(
      key,
      {
        status: 200,
        statusText: '',
        headers: { etag: answer.etag, expires: String(answer.expires) },
        body: answer.body,
        binary: false,
      },
      seconds,
    );
    return answer;
  }
}
