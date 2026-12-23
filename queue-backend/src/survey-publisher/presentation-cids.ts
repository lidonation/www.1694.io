import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';

export const PRESENTATION_CIDS_REDIS = Symbol('PRESENTATION_CIDS_REDIS');
const TTL_SECONDS = 7 * 24 * 60 * 60;

const key = (documentHash: string) => `survey-presentation-cid:${documentHash}`;

/**
 * CIDs of uploaded presentation documents, kept where every queue pod finds
 * them. Keyed by the document's own hash, so a release that changes the wording
 * never pairs new bytes with an old CID.
 */
@Injectable()
export class PresentationCids {
  private readonly logger = new Logger(PresentationCids.name);
  constructor(
    @Inject(PRESENTATION_CIDS_REDIS)
    private readonly redis: Pick<Redis, 'get' | 'set' | 'del'>,
  ) {}

  get(documentHash: string) {
    return this.redis.get(key(documentHash));
  }

  async keep(documentHash: string, cid: string) {
    await this.redis.set(key(documentHash), cid, 'EX', TTL_SECONDS);
  }

  /** The batch is already sent, so a failure here must not fail its job. */
  async forget(documentHashes: string[]) {
    try {
      await this.redis.del(...documentHashes.map(key));
    } catch (error) {
      this.logger.warn(
        `Could not clear uploaded survey documents: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
