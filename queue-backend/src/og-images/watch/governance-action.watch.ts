import { z } from 'zod';
import {
  BUDGET_PROPOSAL_OG_THROTTLE_MS,
  FUNDED_ENTITY_OG_THROTTLE_MS,
  GOVERNANCE_ACTION_OG_THROTTLE_MS,
  GOVERNANCE_ACTION_WORK_OG_THROTTLE_MS,
} from '../queue';
import {
  governanceActionSource,
  hasTally,
  liveActionIds,
  sourceApi,
  TERMINAL_ACTION_STATUSES,
  type GovernanceActionSource,
} from '../types/governance-action';
import { readEach, type OgObservation, type OgWatch } from './og-watch';

const watchedAction = governanceActionSource.extend({
  identity: z.object({
    txHash: z.string(),
    certIndex: z.number().int().nonnegative(),
  }),
  origin: z.object({ proposals: z.array(z.object({ id: z.string() })) }),
});
export type WatchedAction = z.infer<typeof watchedAction>;

export type WatchedActionReader = {
  liveIds(): Promise<string[]>;
  record(id: string): Promise<WatchedAction | null>;
};

export function backendWatchedActionReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): WatchedActionReader {
  const get = sourceApi(base, fetcher);
  return {
    liveIds: () => liveActionIds(get),
    async record(id) {
      const body = await get(`/governance-actions/${encodeURIComponent(id)}`);
      return body === null ? null : watchedAction.parse(body);
    },
  };
}

const round = (value: number | null | undefined, digits: number) =>
  value === null || value === undefined
    ? null
    : Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * What the image shows that can change: the status and, while voting, each
 * body's Yes share and threshold at the precision printed.
 */
export const actionPrint = ({
  status,
  votes,
}: Pick<GovernanceActionSource, 'status' | 'votes'>) =>
  JSON.stringify(
    status === 'voting'
      ? [
          status,
          votes.votingBodies,
          votes.tallies.map((row) => [
            row.body,
            round(row.yesPercentage, 1),
            round(row.threshold ?? row.fallbackThreshold, 2),
            row.seatedYes ?? null,
            row.membersSeated ?? null,
          ]),
        ]
      : [status],
  );

/**
 * Governance actions (#794): every live action, plus watched ones that left
 * the live list. A change also redraws the budget proposals tied to the action
 * (#796) and, once enacted, its Work done tab (#980) and the entities its
 * withdrawal pays (#798).
 */
export function governanceActionWatch(
  recipients: (actionRef: string) => Promise<string[]>,
  reader: WatchedActionReader = backendWatchedActionReader(),
): OgWatch {
  const related = async ({
    id: action,
    type,
    status,
    identity,
    origin,
  }: WatchedAction) => [
    ...origin.proposals.map(({ id }) => ({
      type: 'budget-proposal' as const,
      id,
      throttleMs: BUDGET_PROPOSAL_OG_THROTTLE_MS,
    })),
    ...(status === 'enacted' && type === 'treasury-withdrawal'
      ? [
          {
            type: 'governance-action-work' as const,
            id: action,
            throttleMs: GOVERNANCE_ACTION_WORK_OG_THROTTLE_MS,
          },
        ]
      : []),
    ...(status === 'enacted'
      ? await recipients(`${identity.txHash}#${identity.certIndex}`)
      : []
    ).map((id) => ({
      type: 'funded-entity' as const,
      id,
      throttleMs: FUNDED_ENTITY_OG_THROTTLE_MS,
    })),
  ];
  return {
    type: 'governance-action',
    throttleMs: GOVERNANCE_ACTION_OG_THROTTLE_MS,
    async observe(previous) {
      const live = new Set(await reader.liveIds());
      const ids = [...new Set([...live, ...previous.keys()])];
      const { records, unread } = await readEach(ids, (id) =>
        reader.record(id),
      );
      const current = new Map<string, OgObservation>();
      for (const [id, record] of records) {
        // Gone from the chain, e.g. a rollback: nothing left to draw.
        if (!record) continue;
        if (record.status === 'voting' && !hasTally(record)) {
          unread.set(id, 'no tally');
          continue;
        }
        current.set(id, {
          print: actionPrint(record),
          // A live action whose vote just closed already reads as expired, but
          // can still be ratified at the epoch boundary.
          final: !live.has(id) && TERMINAL_ACTION_STATUSES.has(record.status),
          related: () => related(record),
        });
      }
      return { current, unread };
    },
  };
}
