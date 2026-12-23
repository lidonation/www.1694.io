import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  RUNTIME_CONFIG_SCHEMA,
  validateRuntimeRevision,
  type RuntimeConfigRevision,
  type RuntimeNetwork,
} from './runtime-settings.contract';

export type SourceError =
  'unreachable' | 'rejected' | 'invalid' | 'conflict' | 'regressed';

export interface StoredRuntimeConfig {
  revision: RuntimeConfigRevision | null;
  /** The store holds no revision for this environment. */
  neverPublished: boolean;
  /** Milliseconds since any replica confirmed the current revision, by the database clock. */
  ageMs: number | null;
  lastError: SourceError | null;
}

/** JSON with sorted object keys, so equal content always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`);
  return `{${entries.join(',')}}`;
}

export function revisionHash(revision: RuntimeConfigRevision): string {
  return createHash('sha256').update(canonical(revision)).digest('hex');
}

interface RevisionRow {
  revision: number;
  based_on: number;
  published_at: Date;
  reason: string;
  values: unknown;
  content_hash: string;
}

@Injectable()
export class RuntimeConfigStore {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  async load(environment: RuntimeNetwork): Promise<StoredRuntimeConfig> {
    const [rows, sources] = await Promise.all([
      this.db.query<RevisionRow[]>(
        `SELECT revision, based_on, published_at, reason, "values", content_hash
           FROM runtime_config_revision
          WHERE environment = $1
          ORDER BY revision DESC
          LIMIT 1`,
        [environment],
      ),
      this.db.query<
        { age_ms: string | null; last_error: SourceError | null }[]
      >(
        `SELECT (extract(epoch FROM clock_timestamp() - confirmed_at) * 1000)::bigint AS age_ms,
                last_error
           FROM runtime_config_source WHERE environment = $1`,
        [environment],
      ),
    ]);
    const source = sources[0];
    return {
      revision: rows[0] ? this.parse(rows[0], environment) : null,
      neverPublished: rows.length === 0,
      ageMs:
        source?.age_ms === null || source?.age_ms === undefined
          ? null
          : Math.max(0, Number(source.age_ms)),
      lastError: source?.last_error ?? null,
    };
  }

  /** Append a validated revision; the same number with other content is a conflict. */
  async record(
    revision: RuntimeConfigRevision,
  ): Promise<'recorded' | 'conflict' | 'regressed'> {
    const hash = revisionHash(revision);
    return this.db.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO runtime_config_revision
           (environment, revision, based_on, published_at, reason, "values", content_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (environment, revision) DO NOTHING`,
        [
          revision.environment,
          revision.revision,
          revision.basedOn,
          revision.publishedAt,
          revision.reason,
          JSON.stringify(revision.values),
          hash,
        ],
      );
      const [stored] = await manager.query<
        { content_hash: string; newest: number }[]
      >(
        `SELECT content_hash,
                (SELECT max(revision) FROM runtime_config_revision WHERE environment = $1) AS newest
           FROM runtime_config_revision
          WHERE environment = $1 AND revision = $2`,
        [revision.environment, revision.revision],
      );
      if (stored.content_hash !== hash) return 'conflict';
      return stored.newest > revision.revision ? 'regressed' : 'recorded';
    });
  }

  async confirm(environment: RuntimeNetwork, revision: number | null) {
    await this.db.query(
      `INSERT INTO runtime_config_source (environment, confirmed_revision, confirmed_at)
       VALUES ($1, $2, clock_timestamp())
       ON CONFLICT (environment) DO UPDATE
         SET confirmed_revision = EXCLUDED.confirmed_revision,
             confirmed_at = EXCLUDED.confirmed_at,
             last_error = NULL,
             last_error_at = NULL`,
      [environment, revision],
    );
  }

  async fail(environment: RuntimeNetwork, error: SourceError) {
    await this.db.query(
      `INSERT INTO runtime_config_source (environment, last_error, last_error_at)
       VALUES ($1, $2, clock_timestamp())
       ON CONFLICT (environment) DO UPDATE
         SET last_error = EXCLUDED.last_error, last_error_at = EXCLUDED.last_error_at`,
      [environment, error],
    );
  }

  /** Stored rows are re-validated; a corrupted row is never served. */
  private parse(
    row: RevisionRow,
    environment: RuntimeNetwork,
  ): RuntimeConfigRevision | null {
    const result = validateRuntimeRevision(
      {
        schema: RUNTIME_CONFIG_SCHEMA,
        environment,
        revision: row.revision,
        basedOn: row.based_on,
        publishedAt: new Date(row.published_at).toISOString(),
        reason: row.reason,
        values: row.values,
      },
      environment,
    );
    if (!result.ok || revisionHash(result.revision) !== row.content_hash)
      return null;
    return result.revision;
  }
}
