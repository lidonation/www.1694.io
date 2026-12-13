import { Injectable } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { canonicalActionId } from '../governance/action-id';
import { mapBounded } from '../governance/gateway-actions';

const PAGE = 100;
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
 * stored: a failed read throws GatewayGovernanceUnavailable, never "no survey".
 */
@Injectable()
export class GatewaySurveys {
  constructor(
    private readonly chain: BlockfrostService,
    private readonly fetcher: MetadataFetcher,
  ) {}

  owned(owner: string) {
    return this.walk('surveys', { owner }, gatewaySurvey);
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
        if (error instanceof z.ZodError)
          throw new GatewayGovernanceUnavailable(route, 200);
        throw error;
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

  /** The survey's content document, or null when unreachable or not the anchored bytes. */
  async contentDocument(anchor: ContentAnchor): Promise<unknown> {
    let bytes: Buffer;
    try {
      bytes = await this.fetcher.fetch(anchor.url);
    } catch {
      return null;
    }
    if (blake2bHex(bytes, undefined, 32) !== anchor.hash) return null;
    try {
      return JSON.parse(bytes.toString('utf8')) as unknown;
    } catch {
      return null;
    }
  }

  private async walk<T>(
    route: string,
    query: Record<string, string | number>,
    row: z.ZodType<T>,
  ): Promise<SurveyRead<T>> {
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
        if (seen.has(after)) throw new GatewayGovernanceUnavailable(route, 200);
        seen.add(after);
      }
    } while (after !== null);
    return { rows, slot, epoch, current };
  }
}
