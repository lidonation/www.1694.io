import { GatewayDReps } from '../src/governance/gateway-dreps';
import { vi } from 'vitest';
import { createHash } from 'node:crypto';
import { Module } from '@nestjs/common';
import { canonicalActionId } from '../src/governance/action-id';
import { MAINNET_CALENDAR } from '../src/common/epoch-calendar';
import type { DataSource } from 'typeorm';
import {
  actionRef,
  GatewayActions,
  type ActionList,
  type ActionListFilter,
  type GatewayAction,
} from '../src/governance/gateway-actions';
import { GatewayVotes } from '../src/governance/gateway-votes';
import {
  type ActivityDelegation,
  GatewayActivity,
  type ActivityVote,
  type ActivityVoteParameters,
} from '../src/governance/gateway-activity';
import {
  drepAliasKey,
  drepIdAliasKey,
} from '../src/governance/drep-stake.util';
import type { DrepGatewayReads } from '../src/voter/drep-gateway-reads';
import { byTimeThenId } from '../src/activity/activity-votes';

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

/** Every request-time action read, answered from a fake gateway action list. */
export function actionReads(list: () => Promise<ActionList>) {
  const byRef = async () => {
    const { actions, ...point } = await list();
    return { byRef: new Map(actions.map((a) => [actionRef(a), a])), point };
  };
  return {
    byIds: async (refs: readonly string[]) => {
      const { byRef: all } = await byRef();
      const wanted = new Set(refs.map((ref) => ref.toLowerCase()));
      return new Map([...all].filter(([ref]) => wanted.has(ref)));
    },
    findWithPoint: async (ref: string) => {
      const { byRef: all, point } = await byRef();
      const action = all.get(ref.toLowerCase());
      return action ? { action, ...point } : null;
    },
    listActions: async ({ type }: ActionListFilter = {}) => {
      const { actions, ...point } = await list();
      return {
        actions: actions.filter((a) => !type || a.governance_type === type),
        ...point,
      };
    },
    returnAddressCount: async (address: string) =>
      (await list()).actions.filter((a) => a.return_address === address).length,
    point: async () => {
      const { updatedAt, epoch } = await list();
      return { updatedAt, epoch };
    },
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
  const list = () =>
    Promise.resolve({
      actions,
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
    ...actionReads(list),
    openActions: () => Promise.resolve(actions),
    anchor,
    anchorOrThrow: anchor,
    withdrawals: () => Promise.resolve([]),
    description: () => Promise.resolve(null),
    epochBounds: () => Promise.resolve(new Map()),
  } as unknown as GatewayActions;
}

/** Gateway votes with no tally or vote rows for any action. */
export function fakeVotes() {
  return {
    tallies: () => Promise.resolve(new Map()),
    actionVoters: () =>
      Promise.resolve({
        rows: [],
        total: 0,
        counts: { yes: 0, no: 0, abstain: 0 },
      }),
    voterCounts: () => Promise.resolve({ yes: 0, no: 0, abstain: 0 }),
    committeeVoters: () => Promise.resolve([]),
    committeeVotes: () => Promise.resolve([]),
  } as unknown as GatewayVotes;
}

type EventsPage = {
  order: 'asc' | 'desc';
  limit: number;
  at?: number;
  after?: string;
};

/** One page of `rows` (chain order) as the route serves it: order, inclusive Unix-second `at`, `after`, `limit`. */
function servePage<T extends { time: number }>(rows: T[], page: EventsPage) {
  if (page.order === 'desc') rows = [...rows].reverse();
  let start = 0;
  if (page.after) start = Number(page.after);
  else if (page.at !== undefined) {
    const at = page.at * 1e6;
    start = rows.findIndex((v) =>
      page.order === 'desc' ? v.time < at + 1e6 : v.time >= at,
    );
    if (start < 0) start = rows.length;
  }
  return {
    items: rows.slice(start, start + page.limit),
    next: start + page.limit < rows.length ? String(start + page.limit) : null,
  };
}

/**
 * The gateway's `activity/events` and `activity/epochs` answering from `read`
 * (votes) and `readDelegations`, re-read on every call: chain order, filters,
 * `order`, an inclusive Unix-second `at`, `after` cursors and `limit`, as the
 * route serves them. `calls` records each request's parameters.
 */
export function fakeActivity(
  read: () => Promise<ActivityVote[]> = () =>
    Promise.resolve<ActivityVote[]>([]),
  readDelegations: () => Promise<ActivityDelegation[]> = () =>
    Promise.resolve<ActivityDelegation[]>([]),
) {
  const calls: Record<string, unknown>[] = [];
  const matching = async (parameters: ActivityVoteParameters) =>
    (await read())
      .filter(
        (v) =>
          (!parameters.drep ||
            drepIdAliasKey(v.voter) === drepIdAliasKey(parameters.drep)) &&
          (!parameters.action || v.proposal_id === parameters.action) &&
          (!parameters.type || v.governance_type === parameters.type),
      )
      .sort(byTimeThenId);
  const delegationsOf = async (parameters: ActivityVoteParameters) =>
    (await readDelegations())
      .filter(
        (d) =>
          !parameters.drep ||
          drepIdAliasKey(d.drep_id) === drepIdAliasKey(parameters.drep),
      )
      .sort(byTimeThenId);
  const activity = {
    calls,
    votes: vi.fn(
      async (parameters: ActivityVoteParameters, page: EventsPage) => {
        calls.push({ ...parameters, ...page });
        const { items, next } = servePage(await matching(parameters), page);
        return { votes: items, next };
      },
    ),
    delegations: vi.fn(
      async (parameters: ActivityVoteParameters, page: EventsPage) => {
        calls.push({ ...parameters, ...page });
        const { items, next } = servePage(
          await delegationsOf(parameters),
          page,
        );
        return { delegations: items, next };
      },
    ),
    // The fake tip is the newest event; an epoch past it is not reached yet (the route's 404).
    epochVotes: vi.fn(
      async (epoch: number, parameters: ActivityVoteParameters) => {
        const events = [
          ...(await read()).map((v) => ({
            time: v.time,
            epoch: v.epoch,
            at: v.block_time,
          })),
          ...(await readDelegations()).map((d) => ({
            time: d.time,
            epoch: d.epoch,
            at: d.timestamp,
          })),
        ];
        const tip = events.reduce<(typeof events)[number] | null>(
          (newest, v) => (!newest || v.time > newest.time ? v : newest),
          null,
        );
        const reached = !!tip && epoch <= tip.epoch;
        const delegation = parameters.category === 'delegation';
        return {
          epoch,
          votes: delegation
            ? 0
            : (await matching(parameters)).filter((v) => v.epoch === epoch)
                .length,
          delegations: delegation
            ? (await delegationsOf(parameters)).filter((d) => d.epoch === epoch)
                .length
            : 0,
          closed: reached && epoch < tip.epoch,
          updatedAt: reached ? tip.at : null,
        };
      },
    ),
  };
  return activity as unknown as GatewayActivity & typeof activity;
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
  const list = async () => ({
    actions: (await read()).map((r) => r.action),
    updatedAt: new Date().toISOString(),
    epoch: 700,
  });
  return {
    ...fakeGateway(),
    ...actionReads(list),
    openActions: async () => (await list()).actions,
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

/** A spec's seeded `proposal_votes` DRep rows, shaped as the gateway's activity vote events. */
export function seededDrepVotes(
  db: Pick<DataSource, 'query'>,
  anchor = MAINNET_CALENDAR[0],
  duration = MAINNET_CALENDAR[1],
) {
  // Rows are re-read only when the seeded tables change, so large fixtures stay fast.
  let held: { stamp: string; votes: ActivityVote[] } | undefined;
  return async (): Promise<ActivityVote[]> => {
    const [{ stamp }] = await db.query<{ stamp: string }[]>(
      `${FAKE_GATEWAY_SQL} SELECT concat_ws(':',(SELECT count(*) || ':' || COALESCE(sum(hashtext(v::text)),0) FROM proposal_votes v),
        (SELECT count(*) || ':' || COALESCE(sum(hashtext(p::text)),0) FROM proposals p)) AS stamp`,
    );
    if (held?.stamp === stamp) return held.votes;
    const rows = await db.query<
      Array<{
        id: string;
        proposal_id: string;
        governance_type: string | null;
        voter: string;
        vote: string;
        block_time: string;
        anchor_url: string | null;
        anchor_hash: string | null;
      }>
    >(`${FAKE_GATEWAY_SQL} SELECT v.id::text, v.proposal_id, p.governance_type, v.voter, lower(v.vote) AS vote, v.anchor_url, v.anchor_hash,
      to_char(v.block_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS block_time
      FROM proposal_votes v LEFT JOIN proposals p ON p.id=v.proposal_id
      WHERE v.voter_role='drep' AND v.block_time IS NOT NULL ORDER BY v.block_time, v.id`);
    const votes = rows.map((row) => ({
      id: `${row.id.padStart(64, '0')}:0`,
      time:
        Date.parse(row.block_time) * 1000 +
        Number(/\.\d{3}(\d{3})/.exec(row.block_time)?.[1] ?? 0),
      voter: row.voter,
      proposal_id: seededActionId(row.proposal_id),
      ref: `${seededTxHash(row.proposal_id)}#0`,
      vote: row.vote as ActivityVote['vote'],
      block_time: row.block_time,
      epoch: Math.floor((Date.parse(row.block_time) - anchor) / duration),
      anchor_url: row.anchor_url,
      anchor_hash: row.anchor_hash,
      governance_type: (row.governance_type ?? 'InfoAction')
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase(),
    }));
    held = { stamp, votes };
    return votes;
  };
}

/**
 * A spec's seeded `drep_timeline_event` delegation rows (a test-only TEMP
 * table), shaped as the gateway's activity delegation events. The amount
 * stands in for one the gateway does not serve yet.
 */
export function seededDelegations(
  db: Pick<DataSource, 'query'>,
  anchor = MAINNET_CALENDAR[0],
  duration = MAINNET_CALENDAR[1],
) {
  return async (): Promise<ActivityDelegation[]> => {
    const rows = await db.query<
      Array<{
        id: string;
        drep_id: string;
        stake_address: string | null;
        timestamp: string;
        epoch: number | null;
        amount: string | null;
      }>
    >(`${FAKE_GATEWAY_SQL} SELECT e.id::text, e.drep_id, COALESCE(e.stake_address,e.metadata->>'stake_address') AS stake_address,
      to_char(e.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS timestamp, e.epoch,
      CASE WHEN e.metadata->>'total_stake' ~ '^[0-9]+$' THEN e.metadata->>'total_stake' END AS amount
      FROM drep_timeline_event e WHERE e.event_type='delegation' AND e.drep_id IS NOT NULL ORDER BY e.timestamp, e.id`);
    return rows.map((row) => ({
      id: row.id,
      time:
        Date.parse(row.timestamp) * 1000 +
        Number(/\.\d{3}(\d{3})/.exec(row.timestamp)?.[1] ?? 0),
      drep_id: row.drep_id,
      stake_address: row.stake_address,
      timestamp: row.timestamp,
      epoch:
        row.epoch ??
        Math.floor((Date.parse(row.timestamp) - anchor) / duration),
      amount_lovelace: row.amount,
    }));
  };
}

/** Stands in for GatewayActionsModule, so no gateway or Redis is reached. */
export function fakeGatewayModule(
  gateway: GatewayActions,
  votes: GatewayVotes = fakeVotes(),
  activity: GatewayActivity = fakeActivity(),
  dreps: Pick<GatewayDReps, 'canonicalId'> = {
    canonicalId: () => Promise.resolve(null),
  },
) {
  @Module({
    providers: [
      { provide: GatewayActions, useValue: gateway },
      { provide: GatewayVotes, useValue: votes },
      { provide: GatewayActivity, useValue: activity },
      { provide: GatewayDReps, useValue: dreps },
    ],
    exports: [GatewayActions, GatewayVotes, GatewayActivity, GatewayDReps],
  })
  class FakeGatewayActionsModule {}
  return FakeGatewayActionsModule;
}

/**
 * The gateway's DRep names, answering from a spec's seeded `dreps` table (a
 * test-only TEMP table): CIP-119 givenName, matched by credential so a CIP-105
 * and a CIP-129 spelling of one DRep share a name.
 */
export function seededDrepNames(db: Pick<DataSource, 'query'>) {
  return {
    names: async (ids: string[]) => {
      const rows = await db.query<
        { drep_id: string; hex: string | null; name: string | null }[]
      >(
        `${FAKE_GATEWAY_SQL} SELECT drep_id, hex, NULLIF(COALESCE(metadata->'json_metadata'->'body'->'givenName'->>'@value',
          CASE WHEN jsonb_typeof(metadata->'json_metadata'->'body'->'givenName')='string'
            THEN metadata->'json_metadata'->'body'->>'givenName' END),'') AS name FROM dreps`,
      );
      const byKey = new Map<string, string | null>();
      for (const row of rows) {
        byKey.set(`id:${row.drep_id}`, row.name);
        byKey.set(drepIdAliasKey(row.drep_id), row.name);
        if (row.hex)
          byKey.set(
            drepAliasKey({ drepId: row.drep_id, hex: row.hex }),
            row.name,
          );
      }
      return new Map(
        ids.map((id) => [
          id,
          byKey.get(drepIdAliasKey(id)) ?? byKey.get(`id:${id}`) ?? null,
        ]),
      );
    },
  } as unknown as DrepGatewayReads;
}
