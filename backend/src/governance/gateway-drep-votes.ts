import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { canonicalActionId } from './action-id';
import type { DRepVotesFilters } from 'src/common/drep-votes.types';
import type { DRepVotesQueryResult } from './drep-votes';

const count = z.number().int().nonnegative();
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const text = z
  .string()
  .nullish()
  .transform((value) => value ?? null);
const timestamp = z.iso.datetime({ offset: true });
const row = z
  .object({
    id: z.string(),
    tx_hash: hash,
    cert_index: count.max(65535),
    vote: z.enum(['yes', 'no', 'abstain']).nullable(),
    vote_tx_hash: hash.nullable(),
    vote_time: timestamp.nullish().transform((value) => value ?? null),
    vote_epoch: count.nullable(),
    anchor_url: z.string().nullable(),
    anchor_hash: hash.nullable(),
    governance_type: z.string().nullable(),
    status: z.enum([
      'voting_open',
      'ratified',
      'enacted',
      'dropped',
      'expired',
      'unknown',
    ]),
    expiration_epoch: count.nullish().transform((value) => value ?? null),
    ratified_epoch: count.nullish().transform((value) => value ?? null),
    enacted_epoch: count.nullish().transform((value) => value ?? null),
    dropped_epoch: count.nullish().transform((value) => value ?? null),
    expired_epoch: count.nullish().transform((value) => value ?? null),
    title: text,
    abstract: text,
    proposal_rationale: text,
    proposal_anchor_hash: hash.nullable(),
  })
  .refine(
    (r) =>
      hash.safeParse(r.tx_hash).success &&
      Number.isInteger(r.cert_index) &&
      r.cert_index >= 0 &&
      r.cert_index <= 65535 &&
      r.id === canonicalActionId(`${r.tx_hash}#${r.cert_index}`),
  );

const history = z.enum(['verified', 'unverified']).optional();
const page = z.object({
  history,
  located_page: count.min(1).nullable(),
  total_items: count,
  totals: z
    .object({
      yes: count,
      no: count,
      abstain: count,
      didNotVote: count,
      votes: count,
      actions: count,
    })
    .nullable(),
  registration_epoch: count.nullable(),
  rows: z.array(row).max(100),
  epoch: count,
  updated_at: timestamp,
});

export function gatewayDrepVotesQuery(
  limit: number,
  offset: number,
  filters: DRepVotesFilters,
  locate?: string,
): string {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (filters.vote) params.set('vote', filters.vote);
  if (filters.actionType) params.set('action_type', filters.actionType);
  if (filters.status) params.set('status', filters.status);
  if (locate) params.set('locate', locate);
  return params.toString();
}

export function parseGatewayDrepVotes(payload: unknown, limit: number) {
  const result = page.safeParse(payload);
  if (!result.success || result.data.rows.length > limit) {
    throw new ServiceUnavailableException('Invalid gateway voting record');
  }
  const { epoch, updated_at, history, ...record } = result.data;
  return {
    // Runtime validation requires the nullable keys; this project disables strictNullChecks.
    record: record as DRepVotesQueryResult,
    history,
    freshness: {
      updatedAt: new Date(updated_at).toISOString(),
      epoch,
      chainEpoch: epoch,
    },
  };
}

export function parseGatewayVoteAnchor(payload: unknown): boolean {
  const result = z.object({ known: z.boolean(), history }).safeParse(payload);
  if (!result.success) {
    throw new ServiceUnavailableException(
      'Invalid gateway vote anchor response',
    );
  }
  if (!result.data.known && result.data.history === 'unverified') {
    throw new ServiceUnavailableException('Vote anchor history is unverified');
  }
  return result.data.known;
}
