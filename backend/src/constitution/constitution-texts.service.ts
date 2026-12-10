import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { blake2bHex } from 'blakejs';
import { DataSource } from 'typeorm';
import { METADATA_URL_MAX_BYTES } from '../common/metadata-limits';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { interimConstitution } from './constitution-history';
import { indexedConstitution } from './constitution-source';
import {
  constitutionMarkdown,
  parseConstitutionText,
} from './constitution-text';
import type {
  ConstitutionAnchor,
  ConstitutionText,
  ConstitutionTextCheck,
} from './constitution.types';

export interface ConstitutionTextResult {
  textCheck: ConstitutionTextCheck;
  textSource: string | null;
  text: ConstitutionText | null;
}

interface StoredText {
  text_check: ConstitutionTextCheck | null;
  /** Exact text, so it can be compared with what is kept in memory. */
  fetched_at: string | null;
  /** Only selected when the kept bytes changed since they were parsed. */
  body: Buffer | null;
  source_host: string | null;
}

interface KeptText {
  fetchedAt: string;
  result: ConstitutionTextResult;
}

const unavailable: ConstitutionTextResult = {
  textCheck: 'unreachable',
  textSource: null,
  text: null,
};
/** Per run, so a run of ten-second fetches ends well inside its lease. */
const FETCHES_PER_RUN = 5;
const LEASE = "interval '5 minutes'";
/** One minute after the first failure, doubling to at most six hours. */
const BACKOFF =
  "least(interval '1 minute' * power(2, least(attempts, 20)), interval '6 hours')";
const MAX_KEPT = 50;

/** Every constitution anchor the chain has recorded, the Interim first. */
export function constitutionAnchors(
  descriptions: unknown[],
): ConstitutionAnchor[] {
  const anchors = new Map<string, ConstitutionAnchor>([
    [interimConstitution.anchor.hash, interimConstitution.anchor],
  ]);
  for (const description of descriptions) {
    const anchor = indexedConstitution(description)?.anchor;
    if (
      anchor &&
      !anchors.has(anchor.hash) &&
      Buffer.byteLength(anchor.url, 'utf8') <= METADATA_URL_MAX_BYTES
    )
      anchors.set(anchor.hash, anchor);
  }
  return [...anchors.values()];
}

/**
 * Keeps each constitution text: fetched from its anchor (ipfs:// through our
 * gateway), checked with blake2b-256 against the anchor hash, and stored once
 * it matches. Readers only ever read what is stored; failures and mismatches
 * are retried by the job with backoff, and a mismatch keeps its bytes.
 */
@Injectable()
export class ConstitutionTexts implements OnApplicationBootstrap {
  private readonly logger = new Logger(ConstitutionTexts.name);
  /**
   * Kept texts, each parsed once per fetch. A match never changes, so it is served
   * without a query; a mismatch is parsed again only when its bytes change.
   */
  private readonly kept = new Map<string, KeptText>();
  /** One read per anchor at a time, so concurrent readers share one parse. */
  private readonly reading = new Map<string, Promise<ConstitutionTextResult>>();
  /** The last failure logged, so a lasting outage is logged once, not every minute. */
  private failure: string | null = null;
  private gatewayFailure: string | null = null;

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(MetadataFetcher) private readonly fetcher: MetadataFetcher,
    @Inject(GatewayActions) private readonly gateway: GatewayActions,
  ) {}

  read(anchor: ConstitutionAnchor | null): Promise<ConstitutionTextResult> {
    if (!anchor) return Promise.resolve(unavailable);
    const kept = this.kept.get(anchor.hash);
    if (kept?.result.textCheck === 'match') return Promise.resolve(kept.result);
    const pending = this.reading.get(anchor.hash);
    if (pending !== undefined) return pending;
    const reading = this.load(anchor.hash, kept).finally(() =>
      this.reading.delete(anchor.hash),
    );
    this.reading.set(anchor.hash, reading);
    return reading;
  }

  private async load(
    hash: string,
    kept: KeptText | undefined,
  ): Promise<ConstitutionTextResult> {
    const [row] = await this.db.query<StoredText[]>(
      `SELECT text_check, source_host, fetched_at::text AS fetched_at,
         CASE WHEN fetched_at::text IS DISTINCT FROM $2 THEN body END AS body
       FROM constitution_texts WHERE anchor_hash = $1`,
      [hash, kept?.fetchedAt ?? null],
    );
    if (
      !row?.fetched_at ||
      (row.text_check !== 'match' && row.text_check !== 'mismatch')
    )
      return unavailable;
    // The bytes are rewritten, and fetched_at moved, whenever the check changes.
    if (kept?.fetchedAt === row.fetched_at) return kept.result;
    if (!row.body) return unavailable;
    const markdown = constitutionMarkdown(row.body);
    const result: ConstitutionTextResult = {
      textCheck: row.text_check,
      textSource: row.source_host,
      text: markdown === null ? null : parseConstitutionText(markdown),
    };
    this.kept.delete(hash);
    if (this.kept.size >= MAX_KEPT) {
      const [oldest] = this.kept.keys();
      this.kept.delete(oldest);
    }
    this.kept.set(hash, { fetchedAt: row.fetched_at, result });
    return result;
  }

  onApplicationBootstrap() {
    void this.refresh();
  }

  @Cron('0 * * * * *', { waitForCompletion: true })
  async refresh(): Promise<void> {
    try {
      const anchors = constitutionAnchors(await this.descriptions());
      await this.db.query(
        `INSERT INTO constitution_texts (anchor_hash, anchor_url)
         SELECT * FROM unnest($1::text[], $2::text[])
         ON CONFLICT (anchor_hash) DO NOTHING`,
        [anchors.map((a) => a.hash), anchors.map((a) => a.url)],
      );
      // A CTE so the driver returns the claimed rows rather than an update count.
      const due = await this.db.query<
        { anchor_hash: string; anchor_url: string }[]
      >(
        `WITH claimed AS (
           UPDATE constitution_texts SET next_attempt_at = clock_timestamp() + ${LEASE}
           WHERE anchor_hash IN (
             SELECT anchor_hash FROM constitution_texts
             WHERE next_attempt_at <= clock_timestamp()
             ORDER BY next_attempt_at, anchor_hash LIMIT ${FETCHES_PER_RUN}
             FOR UPDATE SKIP LOCKED)
           RETURNING anchor_hash, anchor_url)
         SELECT anchor_hash, anchor_url FROM claimed ORDER BY anchor_hash`,
      );
      for (const row of due)
        await this.fetchOne({ hash: row.anchor_hash, url: row.anchor_url });
      this.failure = null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== this.failure)
        this.logger.warn(`Constitution texts not refreshed: ${message}`);
      this.failure = message;
    }
  }

  /** On-chain bodies of `new_constitution` actions; none while the gateway cannot answer. */
  private async descriptions(): Promise<unknown[]> {
    try {
      const { actions } = await this.gateway.listActions({
        type: 'new_constitution',
      });
      const bodies = await mapBounded(
        actions.filter((a) => a.governance_type === 'new_constitution'),
        (a) => this.gateway.description(a),
      );
      this.gatewayFailure = null;
      return bodies;
    } catch (error) {
      const reason = gatewayFailureReason(error);
      if (reason !== this.gatewayFailure)
        this.logger.warn(
          `Constitution actions unavailable (${reason}); kept anchors still refresh`,
        );
      this.gatewayFailure = reason;
      return [];
    }
  }

  private async fetchOne(anchor: ConstitutionAnchor): Promise<void> {
    let body: Buffer | null;
    try {
      body = await this.fetcher.fetch(anchor.url);
    } catch (error) {
      body = null;
      // Retries back off to six hours, so a lasting outage stays quiet.
      this.logger.warn(
        `Constitution text ${anchor.hash} is unreachable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const check: ConstitutionTextCheck =
      body === null
        ? 'unreachable'
        : blake2bHex(body, undefined, 32) === anchor.hash
          ? 'match'
          : 'mismatch';
    if (check === 'mismatch')
      this.logger.warn(
        `Constitution text ${anchor.hash} does not match its anchor`,
      );
    // An unreachable retry keeps a mismatched text so the page can still show it.
    await this.db.query(
      `UPDATE constitution_texts SET
         text_check = CASE WHEN $2::text = 'unreachable' AND text_check = 'mismatch'
           THEN 'mismatch' ELSE $2::text END,
         body = COALESCE($3::bytea, body),
         source_host = COALESCE($4::text, source_host),
         fetched_at = CASE WHEN $3::bytea IS NULL THEN fetched_at ELSE clock_timestamp() END,
         attempts = attempts + 1,
         next_attempt_at = CASE WHEN $2::text = 'match' THEN NULL
           ELSE clock_timestamp() + ${BACKOFF} END
       WHERE anchor_hash = $1 AND text_check IS DISTINCT FROM 'match'`,
      [anchor.hash, check, body, body && this.sourceHost(anchor.url)],
    );
  }

  /** The host the request went to: our gateway for ipfs:// anchors. */
  private sourceHost(url: string): string {
    const target = url.startsWith('ipfs://')
      ? (this.config.get<string>('IPFS_GATEWAY_URL') ?? '')
      : url;
    try {
      return new URL(target).host;
    } catch {
      return 'unknown';
    }
  }
}
