import { Processor, WorkerHost } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { blake2bHex } from 'blakejs';
import { DataSource } from 'typeorm';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import { METADATA_URL_MAX_BYTES } from '../action-surveys/shared/metadata-limits';
import {
  GatewayActions,
  mapBounded,
} from '../governance-core/governance/gateway-actions';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { failureReasons, plural } from './failure-reasons';
import {
  indexedConstitution,
  interimConstitution,
  type ConstitutionAnchor,
} from './shared/constitution/constitution-anchors';

/** Per run, so a run of ten-second fetches ends well inside its lease. */
const FETCHES_PER_RUN = 5;
const LEASE = "interval '5 minutes'";
/** One minute after the first failure, doubling to at most six hours. */
const BACKOFF =
  "least(interval '1 minute' * power(2, least(attempts, 20)), interval '6 hours')";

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
 * gateway), checked with blake2b-256 against the anchor hash, and stored once it
 * matches. Failures and mismatches are retried with backoff, and a mismatch keeps
 * its bytes. The backend only reads what is stored.
 */
@Processor(Queues.CONSTITUTION_TEXTS, { metrics: WORKER_METRICS })
export class ConstitutionTexts extends WorkerHost {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly fetcher: MetadataFetcher,
    private readonly gateway: GatewayActions,
  ) {
    super();
  }

  async process() {
    const { descriptions, unread } = await this.descriptions();
    await this.keep(constitutionAnchors(descriptions));
    const due = await this.claim();
    const counts = { match: 0, mismatch: 0, unreachable: 0 };
    const failures: unknown[] = [];
    for (const anchor of due) {
      try {
        const { check, error } = await this.fetchOne(anchor);
        counts[check]++;
        if (check === 'unreachable') failures.push(error);
      } catch (error) {
        failures.push(error);
      }
    }
    const problems: string[] = [];
    if (unread.length)
      problems.push(
        `constitution actions could not be read (${failureReasons(unread, gatewayFailureReason)})`,
      );
    if (failures.length)
      problems.push(
        `${failures.length} of ${plural(due.length, 'constitution text')} could not be fetched (${failureReasons(failures)})`,
      );
    if (problems.length)
      throw new Error(
        `${problems.join('; ')}. ${counts.match} matched, ${counts.mismatch} mismatched.`,
      );
    return {
      due: due.length,
      matched: counts.match,
      mismatched: counts.mismatch,
    };
  }

  /** On-chain bodies of `new_constitution` actions; one that fails does not hide the rest. */
  private async descriptions() {
    const unread: unknown[] = [];
    try {
      const { actions } = await this.gateway.listActions({
        type: 'new_constitution',
      });
      const descriptions = await mapBounded(
        actions.filter((a) => a.governance_type === 'new_constitution'),
        (action) =>
          this.gateway.description(action).catch((error: unknown) => {
            unread.push(error);
            return null;
          }),
      );
      return { descriptions, unread };
    } catch (error) {
      return { descriptions: [], unread: [error] };
    }
  }

  private async keep(anchors: ConstitutionAnchor[]) {
    await this.db.query(
      `INSERT INTO constitution_texts (anchor_hash, anchor_url)
       SELECT * FROM unnest($1::text[], $2::text[])
       ON CONFLICT (anchor_hash) DO NOTHING`,
      [anchors.map((a) => a.hash), anchors.map((a) => a.url)],
    );
  }

  private claim() {
    // A CTE so the driver returns the claimed rows rather than an update count.
    return this.db.query<ConstitutionAnchor[]>(
      `WITH claimed AS (
         UPDATE constitution_texts SET next_attempt_at = clock_timestamp() + ${LEASE}
         WHERE anchor_hash IN (
           SELECT anchor_hash FROM constitution_texts
           WHERE next_attempt_at <= clock_timestamp()
           ORDER BY next_attempt_at, anchor_hash LIMIT ${FETCHES_PER_RUN}
           FOR UPDATE SKIP LOCKED)
         RETURNING anchor_hash, anchor_url)
       SELECT anchor_hash AS hash, anchor_url AS url FROM claimed ORDER BY anchor_hash`,
    );
  }

  private async fetchOne(anchor: ConstitutionAnchor) {
    let body: Buffer | null = null;
    let error: unknown;
    try {
      body = await this.fetcher.fetch(anchor.url);
    } catch (reason) {
      error = reason;
    }
    const check =
      body === null
        ? 'unreachable'
        : blake2bHex(body, undefined, 32) === anchor.hash
          ? 'match'
          : 'mismatch';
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
    return { check, error } as const;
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
