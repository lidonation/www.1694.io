import { createHash } from 'node:crypto';
import { Module } from '@nestjs/common';
import { canonicalActionId } from '../src/governance/action-id';
import { MAINNET_CALENDAR } from '../src/common/epoch-calendar';
import type { DataSource } from 'typeorm';
import {
  actionRef,
  GatewayActions,
  type ActionSnapshot,
  type GatewayAction,
} from '../src/governance/gateway-actions';
import {
  GatewayVotes,
  type GatewayVote,
} from '../src/governance/gateway-votes';

/** An open info action at `<tx hash>#<index>`; overrides fill in the rest. */
export const chainAction = (
  ref: string,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => {
  const [txHash, index = '0'] = ref.split('#');
  return {
    id: ref,
    tx_hash: txHash,
    cert_index: Number(index),
    governance_type: 'info_action',
    status: null,
    deposit: '100000000000',
    return_address: null,
    submitted_epoch: 690,
    submitted_at: '2026-11-01T00:00:00Z',
    expiration: 999,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: 'https://example.org/action.jsonld',
    anchor_hash: txHash,
    ...overrides,
  };
};

/** `byIds`, `findWithPoint` and `find` answered from a fake catalogue snapshot. */
export function idReads(snapshot: () => Promise<ActionSnapshot>) {
  const findWithPoint = async (ref: string) => {
    const { byRef, updatedAt, epoch } = await snapshot();
    const action = byRef.get(ref.toLowerCase());
    return action ? { action, updatedAt, epoch } : null;
  };
  return {
    byIds: async (refs: readonly string[]) => {
      const { byRef } = await snapshot();
      const wanted = new Set(refs.map((ref) => ref.toLowerCase()));
      return new Map([...byRef].filter(([ref]) => wanted.has(ref)));
    },
    findWithPoint,
    find: async (ref: string) => (await findWithPoint(ref))?.action ?? null,
  };
}

/**
 * A gateway answering from `actions`, read on every call so a spec can change
 * them; `documents` holds the matching anchor document of each action by its reference.
 */
export function fakeGateway(
  actions: GatewayAction[] = [],
  documents: Record<string, unknown> = {},
) {
  const snapshot = () =>
    Promise.resolve({
      actions,
      byRef: new Map(actions.map((a) => [actionRef(a), a])),
      updatedAt: new Date().toISOString(),
      epoch: 700,
    });
  const anchor = (a: GatewayAction) => {
    const document = documents[actionRef(a)];
    return Promise.resolve(
      document === undefined
        ? { state: null, document: null }
        : { state: 'match', document },
    );
  };
  return {
    snapshot,
    ...idReads(snapshot),
    openActions: () => Promise.resolve(actions),
    anchor,
    anchorOrThrow: anchor,
    withdrawals: () => Promise.resolve([]),
    description: () => Promise.resolve(null),
    epochBounds: () => Promise.resolve(new Map()),
    warm: () => Promise.resolve(),
  } as unknown as GatewayActions;
}

/** Gateway votes answering from `drepVotes`; no action has a tally or vote rows. */
export function fakeVotes(
  drepVotes: () => Promise<GatewayVote[]> = () =>
    Promise.resolve<GatewayVote[]>([]),
) {
  return {
    tallies: () => Promise.resolve(new Map()),
    actionVotes: () => Promise.resolve([]),
    drepVotes,
  } as unknown as GatewayVotes;
}

/** Marks the fake gateway's reads of seeded tables, so specs can tell them from app SQL. */
export const FAKE_GATEWAY_SQL = '/* fake gateway */';

/** The transaction hash a seeded `proposals` row stands for on the fake chain. */
export const seededTxHash = (proposalId: string) =>
  createHash('sha256').update(proposalId).digest('hex');

/** The CIP-129 action id a seeded `proposals` row stands for. */
export const seededActionId = (proposalId: string) =>
  canonicalActionId(`${seededTxHash(proposalId)}#0`);

/**
 * A gateway answering from a spec's seeded `proposals` and `proposal_metadata`
 * rows, read on every call: each row is an action at `seededTxHash(id)#0`, and its
 * metadata is the matching anchor document.
 */
export function seededGateway(db: Pick<DataSource, 'query'>) {
  const read = async () => {
    const rows = await db.query<
      Array<{
        id: string;
        governance_type: string | null;
        expiration_epoch: number | null;
        ratified_epoch: number | null;
        enacted_epoch: number | null;
        dropped_epoch: number | null;
        expired_epoch: number | null;
        document: unknown;
      }>
    >(`${FAKE_GATEWAY_SQL} SELECT p.id, p.governance_type, p.expiration_epoch, p.ratified_epoch, p.enacted_epoch,
      p.dropped_epoch, p.expired_epoch, m.json_metadata AS document
      FROM proposals p LEFT JOIN LATERAL (SELECT json_metadata FROM proposal_metadata
        WHERE proposal_id = p.id LIMIT 1) m ON true`);
    return rows.map((row) => ({
      action: chainAction(`${seededTxHash(row.id)}#0`, {
        id: seededActionId(row.id),
        governance_type: (row.governance_type ?? 'InfoAction')
          .replace(/([a-z])([A-Z])/g, '$1_$2')
          .toLowerCase(),
        expiration: row.expiration_epoch,
        ratified_epoch: row.ratified_epoch,
        enacted_epoch: row.enacted_epoch,
        dropped_epoch: row.dropped_epoch,
        expired_epoch: row.expired_epoch,
      }),
      document: row.document,
    }));
  };
  const snapshot = async () => {
    const actions = (await read()).map((r) => r.action);
    return {
      actions,
      byRef: new Map(actions.map((a) => [actionRef(a), a])),
      updatedAt: new Date().toISOString(),
      epoch: 700,
    };
  };
  return {
    ...fakeGateway(),
    snapshot,
    ...idReads(snapshot),
    openActions: async () => (await snapshot()).actions,
    anchor: async (a: GatewayAction) => {
      const found = (await read()).find(
        (r) => actionRef(r.action) === actionRef(a),
      );
      return found?.document == null
        ? { state: null, document: null }
        : { state: 'match', document: found.document };
    },
  } as unknown as GatewayActions;
}

/** A spec's seeded `proposal_votes` DRep rows, shaped as the gateway's vote log. */
export function seededDrepVotes(
  db: Pick<DataSource, 'query'>,
  anchor = MAINNET_CALENDAR[0],
  duration = MAINNET_CALENDAR[1],
) {
  return async (): Promise<GatewayVote[]> => {
    const rows = await db.query<
      Array<{
        id: string;
        proposal_id: string;
        voter: string;
        vote: string;
        block_time: string;
        anchor_url: string | null;
        anchor_hash: string | null;
      }>
    >(`${FAKE_GATEWAY_SQL} SELECT id::text, proposal_id, voter, lower(vote) AS vote, anchor_url, anchor_hash,
      to_char(block_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS block_time
      FROM proposal_votes WHERE voter_role='drep' AND block_time IS NOT NULL ORDER BY block_time, id`);
    return rows.map((row) => ({
      tx_hash: row.id.padStart(64, '0'),
      cert_index: 0,
      proposal_id: seededActionId(row.proposal_id),
      proposal_tx_hash: seededTxHash(row.proposal_id),
      proposal_cert_index: 0,
      voter_role: 'drep',
      voter: row.voter,
      voter_has_script: false,
      vote: row.vote as GatewayVote['vote'],
      counted: true,
      epoch: Math.floor((Date.parse(row.block_time) - anchor) / duration),
      slot: 0,
      voted_at: row.block_time,
      anchor_url: row.anchor_url,
      anchor_hash: row.anchor_hash,
      voting_power: null,
      power_epoch: null,
    }));
  };
}

/** Stands in for GatewayActionsModule, so no gateway or Redis is reached. */
export function fakeGatewayModule(
  gateway: GatewayActions,
  votes: GatewayVotes = fakeVotes(),
) {
  @Module({
    providers: [
      { provide: GatewayActions, useValue: gateway },
      { provide: GatewayVotes, useValue: votes },
    ],
    exports: [GatewayActions, GatewayVotes],
  })
  class FakeGatewayActionsModule {}
  return FakeGatewayActionsModule;
}
