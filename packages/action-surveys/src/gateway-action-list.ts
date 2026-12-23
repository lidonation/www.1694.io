import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { gatewayFailureReason } from './gateway-failure';
import type { GovernanceReader } from './gateway-governance';

export const ACTION_PAGE = 100;
const READ_CONCURRENCY = 8;

const epoch = z.number().int().nonnegative().nullable();
export const actionRow = z.object({
  id: z.string().min(1),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: z.number().int().nonnegative(),
  governance_type: z.string().min(1),
  status: z.string().nullable(),
  deposit: z.string().regex(/^\d+$/).nullable(),
  return_address: z.string().nullable(),
  submitted_epoch: epoch,
  submitted_at: z.string().nullable(),
  expiration: epoch,
  ratified_epoch: epoch,
  enacted_epoch: epoch,
  dropped_epoch: epoch,
  expired_epoch: epoch,
  anchor_url: z.string().nullable(),
  anchor_hash: z.string().nullable(),
});
export type GatewayAction = z.infer<typeof actionRow>;
/** The gateway's indexed point a read was answered at. */
export interface ActionPoint {
  updatedAt: string;
  epoch: number;
}
/** Every action a filter matched, read page by page at request time. */
export interface ActionList extends ActionPoint {
  actions: GatewayAction[];
}
/** Runs `read` over `items` with bounded concurrency, keeping order. */
export async function mapBounded<T, R>(
  items: T[],
  read: (item: T) => Promise<R>,
  concurrency = READ_CONCURRENCY,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency)
    results.push(
      ...(await Promise.all(items.slice(i, i + concurrency).map(read))),
    );
  return results;
}

export const actionRef = (a: Pick<GatewayAction, 'tx_hash' | 'cert_index'>) =>
  `${a.tx_hash}#${a.cert_index}`;

export const actionsUnavailable = (reason: string) =>
  new ServiceUnavailableException(
    `Governance actions are unavailable (${reason}).`,
  );

async function readPages(
  chain: GovernanceReader,
  query: Record<string, string>,
): Promise<{ rows: GatewayAction[]; updatedAt: string; epoch: number }> {
  const rows: GatewayAction[] = [];
  let after: string | null = null;
  let last: { updated_at: string; epoch: number } | undefined;
  const seen = new Set<string>();
  do {
    if (after !== null) {
      if (seen.has(after)) throw actionsUnavailable('repeated list cursor');
      seen.add(after);
    }
    const page = await chain.readGatewayGovernance<unknown>('proposals', {
      limit: ACTION_PAGE,
      order: 'asc',
      ...query,
      ...(after ? { after } : {}),
    });
    rows.push(...z.array(actionRow).parse(page.data));
    last = page;
    after = page.next_cursor ?? null;
  } while (after);
  return {
    rows,
    updatedAt: new Date(last.updated_at).toISOString(),
    epoch: last.epoch,
  };
}

/** Every action matching `query`, read page by page now; never from a cache. */
export async function listActions(
  chain: GovernanceReader,
  query: Record<string, string>,
): Promise<ActionList> {
  try {
    const { rows, ...point } = await readPages(chain, query);
    return { actions: rows, ...point };
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error;
    throw actionsUnavailable(gatewayFailureReason(error));
  }
}
