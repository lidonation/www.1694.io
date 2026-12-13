import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { canonicalActionId } from '../governance/action-id';
import { mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';

const PAGE = 100;

/** Matches the Voting Center's tip cache: one owner listing serves every read for this long. */
const OWNED_TTL_MS = 30_000;
/** Hash-checked content documents are immutable; keep this many bytes of them. */
const CONTENT_CACHE_BYTES = 8 * 1024 * 1024;
const hash = (digits: number) =>
  z.string().regex(new RegExp(`^[0-9a-f]{${digits}}$`));
const count = z.number().int().nonnegative();
const anchorSchema = z.object({ url: z.string().min(1), hash: hash(64) });

export const gatewaySurvey = z.object({
  tx_hash: hash(64),
  survey_index: count,
  slot: count,
  spec_version: z.number().int().nullable(),
  owner: z.object({ kind: z.number().int(), hash: z.string() }).nullable(),
  title: z.string().nullable().optional(),
  eligible_roles: z.array(z.number().int()).nullable(),
  end_epoch: count.nullable(),
  submission_mode: z.number().int().nullable(),
  content_anchor: anchorSchema.nullable(),
  linked_actions: z
    .array(z.object({ tx_hash: hash(64), index: count, valid: z.boolean() }))
    .nullable()
    .transform((links) => links ?? []),
  valid: z.boolean(),
  cancellation: z.unknown().nullable(),
});
const question = z.object({
  question_index: count,
  type_tag: z.number().int(),
  required: z.boolean(),
  options: z.array(z.string()).nullable(),
  option_count: count.nullable(),
});
const surveyDetail = gatewaySurvey.extend({
  questions: z
    .array(question)
    .nullable()
    .transform((questions) => questions ?? []),
});
const response = z.object({
  slot: count,
  tx_index: count,
  response_index: count,
  answers: z
    .array(
      z.object({
        tag: z.number().int(),
        question: z.number().int(),
        option: z.number().int().optional(),
      }),
    )
    .nullable(),
  counted: z.boolean(),
  credential: z
    .object({ kind: z.union([z.literal(0), z.literal(1)]), hash: hash(56) })
    .nullable(),
  /** Present on reads across surveys; a per-survey read omits it. */
  survey: z.object({ tx_hash: hash(64), index: count }).optional(),
});

export type GatewaySurvey = z.infer<typeof gatewaySurvey>;
export type SurveyDetail = z.infer<typeof surveyDetail>;
export type SurveyResponse = z.infer<typeof response>;
export type ContentAnchor = z.infer<typeof anchorSchema>;
export interface SurveyRead<T> {
  rows: T[];
  /** Chain slot the gateway answered at; the earliest of a multi-page walk. */
  slot: number;
  epoch: number;
  current: boolean;
}

export const surveyKey = (txHash: string, index: number) =>
  `${txHash}#${index}`;

/**
 * CIP-179 surveys as the gateway reads them from the chain now. Nothing is
 * stored: a failed read is a 503 carrying the gateway error, never "no survey".
 */
@Injectable()
export class GatewaySurveys {
  private readonly logger = new Logger(GatewaySurveys.name);
  private ownedRead?: {
    owner: string;
    value: Promise<SurveyRead<GatewaySurvey>>;
    until: number;
  };
  private readonly documents = new Map<
    string,
    { value: unknown; size: number }
  >();
  private documentBytes = 0;

  constructor(
    private readonly chain: BlockfrostService,
    private readonly fetcher: MetadataFetcher,
  ) {}

  /**
   * Every survey the platform key owns. The listing only grows, and every
   * Voting Center read needs it, so concurrent and recent callers share one walk.
   */
  owned(owner: string) {
    const cached = this.ownedRead;
    if (cached?.owner === owner && Date.now() < cached.until)
      return cached.value;
    const entry = {
      owner,
      value: this.walk('surveys', { owner }, gatewaySurvey),
      until: Infinity,
    };
    this.ownedRead = entry;
    entry.value.then(
      () => {
        entry.until = Date.now() + OWNED_TTL_MS;
      },
      () => {
        if (this.ownedRead === entry) this.ownedRead = undefined;
      },
    );
    return entry.value;
  }

  /** Surveys that each action (`<tx hash>#<index>`) links, valid or not. */
  async linked(refs: readonly string[]) {
    const reads = await mapBounded([...refs], (ref) =>
      this.walk('surveys', { action: canonicalActionId(ref) }, gatewaySurvey),
    );
    return new Map(refs.map((ref, i) => [ref, reads[i].rows]));
  }

  async details(refs: readonly { txHash: string; index: number }[]) {
    const unique = [
      ...new Map(refs.map((r) => [surveyKey(r.txHash, r.index), r])).values(),
    ];
    const found = await mapBounded(unique, async ({ txHash, index }) => {
      const route = `surveys/${txHash}/${index}`;
      try {
        const answer = await this.chain.readGatewayGovernance<unknown>(route);
        return surveyDetail.parse(answer.data);
      } catch (error) {
        if (
          error instanceof GatewayGovernanceUnavailable &&
          error.status === 404
        )
          return null;
        throw this.unavailable(
          error instanceof z.ZodError
            ? new GatewayGovernanceUnavailable(route, 200)
            : error,
        );
      }
    });
    return new Map(
      found.flatMap((detail) =>
        detail
          ? [[surveyKey(detail.tx_hash, detail.survey_index), detail]]
          : [],
      ),
    );
  }

  responses(kind: 0 | 1, credential: string, role: number) {
    return this.walk(
      'surveys/responses',
      {
        credential_kind: kind,
        credential_hash: credential,
        role,
        counted: 'true',
      },
      response,
    );
  }

  /** Counted answers to one survey from `role`, oldest first. */
  answers(txHash: string, index: number, role: number) {
    return this.walk(
      `surveys/${txHash}/${index}/responses`,
      { role, counted: 'true' },
      response,
    );
  }

  /**
   * The survey's content document, or null when unreachable or not the
   * anchored bytes. A checked document is kept by its hash; a miss is retried.
   */
  async contentDocument(anchor: ContentAnchor): Promise<unknown> {
    const kept = this.documents.get(anchor.hash);
    if (kept) return kept.value;
    let bytes: Buffer;
    try {
      bytes = await this.fetcher.fetch(anchor.url);
    } catch {
      return null;
    }
    if (blake2bHex(bytes, undefined, 32) !== anchor.hash) return null;
    let value: unknown;
    try {
      value = JSON.parse(bytes.toString('utf8')) as unknown;
    } catch {
      return null;
    }
    this.keep(anchor.hash, value, bytes.length);
    return value;
  }

  private keep(hash: string, value: unknown, size: number) {
    if (size > CONTENT_CACHE_BYTES || this.documents.has(hash)) return;
    for (const [oldest, { size: freed }] of this.documents) {
      if (this.documentBytes + size <= CONTENT_CACHE_BYTES) break;
      this.documents.delete(oldest);
      this.documentBytes -= freed;
    }
    this.documents.set(hash, { value, size });
    this.documentBytes += size;
  }

  private async walk<T>(
    route: string,
    query: Record<string, string | number>,
    row: z.ZodType<T>,
  ): Promise<SurveyRead<T>> {
    try {
      const rows: T[] = [];
      const seen = new Set<string>();
      let after: string | null = null;
      let slot = Infinity;
      let epoch = Infinity;
      let current = true;
      do {
        const page = await this.chain.readGatewayGovernance<unknown>(route, {
          ...query,
          limit: PAGE,
          ...(after ? { after } : {}),
        });
        const parsed = z.array(row).safeParse(page.data);
        if (!parsed.success) throw new GatewayGovernanceUnavailable(route, 200);
        rows.push(...parsed.data);
        slot = Math.min(slot, page.slot);
        epoch = Math.min(epoch, page.epoch);
        current &&= page.freshness === 'current';
        after = page.next_cursor ?? null;
        if (after !== null) {
          if (seen.has(after))
            throw new GatewayGovernanceUnavailable(route, 200);
          seen.add(after);
        }
      } while (after !== null);
      return { rows, slot, epoch, current };
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  /**
   * A gateway failure reaches clients as 503 and operators as a credential-free
   * reason. A provider deferral is already a 503 with its retry time, and any
   * other error is a bug, so both pass through unchanged.
   */
  private unavailable(error: unknown): unknown {
    if (!(error instanceof GatewayGovernanceUnavailable)) return error;
    this.logger.warn(
      `CIP-179 survey read failed (${gatewayFailureReason(error)})`,
    );
    return new ServiceUnavailableException('CIP-179 surveys are unavailable', {
      cause: error,
    });
  }
}
