import { HttpService } from '@nestjs/axios';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { LOCK_DURATION_MEDIUM } from '../queue.constants';
import { Queues } from '../queue.types';
import { fetchAnchor } from '../workers/proposal-anchor';
import { Cip179ChainSource } from './chain-source';
import { Cip179Indexer, DEFAULT_OPTIONS } from './indexer';

const LOCK = "hashtext('cip179-index')";

/** A driver error's code (SQLSTATE or errno) is safe to log; its message may hold connection details. */
const errorCode = (error: unknown): string => {
  const code =
    error && typeof error === 'object' && 'code' in error ? error.code : null;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code)
    ? ` (${code})`
    : '';
};

/** Recurring: indexes CIP-179 surveys and 1694.io note keys from db-sync (UI Build 15.1, #574). */
@Injectable()
@Processor(Queues.CIP179_INDEX, { lockDuration: LOCK_DURATION_MEDIUM })
export class Cip179IndexWorker extends WorkerHost {
  private readonly logger = new Logger(Cip179IndexWorker.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly source: Cip179ChainSource,
    private readonly config: ConfigService,
    private readonly http: HttpService,
    private readonly blockfrost: BlockfrostService,
  ) {
    super();
  }

  async process() {
    if (this.config.get<string>('CIP179_INDEX_ENABLED') !== 'true')
      return { status: 'disabled' };
    const chain = this.source.chain();
    if (!chain) {
      this.logger.warn(
        'CIP-179 index skipped: read-only db-sync is not configured for this network',
      );
      return { status: 'source_not_configured' };
    }
    const start = this.config.get<string>('CIP179_INDEX_START_SLOT');
    const options = {
      ...DEFAULT_OPTIONS,
      startSlot: start && /^\d+$/.test(start) ? BigInt(start) : 0n,
    };
    const runner = this.db.createQueryRunner();
    try {
      await runner.connect();
      const [{ locked }] = (await runner.query(
        `SELECT pg_try_advisory_lock(${LOCK}) AS locked`,
      )) as { locked: boolean }[];
      if (!locked) return { status: 'busy' };
      try {
        const indexer = new Cip179Indexer(
          (sql, params) => runner.query(sql, params),
          chain,
          options,
          async (url, hash) => {
            const result = await fetchAnchor(
              url,
              hash,
              this.http,
              this.blockfrost,
            );
            return { check: result.anchorCheck, json: result.jsonMetadata };
          },
        );
        // One transaction per run: a failure leaves no rollback half-applied
        // and no cursor ahead of the rows and decisions it stands for.
        await runner.startTransaction();
        let result: Awaited<ReturnType<Cip179Indexer['run']>>;
        try {
          result = await indexer.run();
          await runner.commitTransaction();
        } catch (error) {
          await runner.rollbackTransaction();
          throw error;
        }
        // Outside the run's transaction: anchor fetches can take seconds each.
        const contents = await indexer.fetchContents();
        const summary = { ...result, contents };
        if (
          result.rows ||
          result.rolledBackBlocks ||
          result.finalized ||
          contents
        )
          this.logger.log(
            JSON.stringify({ action: 'cip179_index_run', ...summary }),
          );
        return summary;
      } finally {
        await runner.query(`SELECT pg_advisory_unlock(${LOCK})`);
      }
    } catch (error) {
      // Never put connection strings, SQL parameters or driver details in BullMQ.
      this.logger.error(`CIP-179 index run failed${errorCode(error)}`);
      // eslint-disable-next-line preserve-caught-error -- the cause can carry connection details
      throw new Error('CIP-179 index run failed');
    } finally {
      await runner.release();
    }
  }
}
