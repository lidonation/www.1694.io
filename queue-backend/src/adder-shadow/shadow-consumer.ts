import { DataSource } from 'typeorm';
import {
  AdderEventError,
  PREVIEW_NETWORK_MAGIC,
  parseExactJson,
  toChainEvent,
} from './adder-events';
import { BlockAssembler, StreamIntegrityError } from './block-assembler';
import {
  ChainContinuityError,
  UnrecoverableRollbackError,
  commitStep,
  haltForResync,
  readCheckpoint,
  shadowSchema,
  skipSource,
} from './shadow-store';

export interface SourceRow {
  position: string;
  json: string;
}
/** An ordered, durable event log written by exactly one Adder process. */
export interface EventSource {
  read(after: string, limit: number): Promise<SourceRow[]>;
}

/** Reads Adder's `postgres` output table in `arrival_id` order (single writer only). */
export function adderPostgresSource(
  db: DataSource,
  table = 'adder_events',
): EventSource {
  const name = shadowSchema(table);
  return {
    read: async (after, limit) =>
      (
        await db.query<SourceRow[]>(
          `SELECT arrival_id::text AS position, event_json::text AS json FROM ${name}
           WHERE ${name}.arrival_id > $1 ORDER BY ${name}.arrival_id LIMIT $2`,
          [after, limit],
        )
      ).map((r) => ({ position: r.position, json: r.json })),
  };
}

export interface ShadowRunOptions {
  source: EventSource;
  shadow: DataSource;
  schema: string;
  networkMagic?: number;
  batchSize?: number;
  requireTransactions?: boolean;
}
export interface ShadowRunResult {
  status: 'caught-up' | 'more' | 'halted';
  applied: number;
  duplicates: number;
  rollbacks: number;
  skipped: number;
  reason?: string;
}

const recoverable = (e: unknown) =>
  e instanceof StreamIntegrityError ||
  e instanceof ChainContinuityError ||
  e instanceof UnrecoverableRollbackError ||
  e instanceof AdderEventError;

/**
 * Applies one batch from the source. Each block commits with its checkpoint, so the run can stop
 * at any point and restart from the stored source position. When the stream cannot be trusted
 * the shadow halts and only a rollback to a committed point (Adder restarted with
 * `--input-chainsync-intersect-point` at the checkpoint) resumes it.
 */
export async function runShadowBatch(
  options: ShadowRunOptions,
): Promise<ShadowRunResult> {
  const { source, shadow, schema } = options;
  const magic = options.networkMagic ?? PREVIEW_NETWORK_MAGIC;
  const limit = options.batchSize ?? 2000;
  const result: ShadowRunResult = {
    status: 'caught-up',
    applied: 0,
    duplicates: 0,
    rollbacks: 0,
    skipped: 0,
  };
  let cp = await readCheckpoint(shadow, schema);
  if (cp.networkMagic !== magic)
    throw new Error(`shadow network ${cp.networkMagic} is not ${magic}`);
  const rows = await source.read(cp.sourcePosition, limit);
  let assembler = new BlockAssembler(options.requireTransactions ?? true);
  let skippedTo: string | null = null;
  const halt = async (reason: string) => {
    await haltForResync(shadow, schema, reason);
    return { ...result, status: 'halted' as const, reason };
  };
  for (const row of rows) {
    try {
      const event = toChainEvent(parseExactJson(row.json), magic);
      if (!event) continue;
      if (cp.awaitingResync) {
        skippedTo = row.position;
        result.skipped++;
        if (
          event.kind !== 'rollback' ||
          (cp.point && event.point.slot > cp.point.slot)
        )
          continue;
        await commitStep(shadow, schema, {
          kind: 'backward',
          point: event.point,
          position: row.position,
        });
        result.rollbacks++;
        skippedTo = null;
        cp = await readCheckpoint(shadow, schema);
        assembler = new BlockAssembler(options.requireTransactions ?? true);
        continue;
      }
      for (const step of assembler.push({ position: row.position, event })) {
        const outcome = await commitStep(shadow, schema, step);
        if (outcome === 'applied') result.applied++;
        else if (outcome === 'duplicate') result.duplicates++;
        else result.rollbacks++;
      }
    } catch (e) {
      if (!recoverable(e)) throw e;
      if (skippedTo) await skipSource(shadow, schema, skippedTo);
      const message = e instanceof Error ? e.message : String(e);
      return halt(`${message} (source row ${row.position})`);
    }
  }
  if (skippedTo) await skipSource(shadow, schema, skippedTo);
  if (rows.length === limit) result.status = 'more';
  else if (cp.awaitingResync)
    return { ...result, status: 'halted', reason: cp.haltReason };
  return result;
}
