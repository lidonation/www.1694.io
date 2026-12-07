import type { EntityManager } from 'typeorm';
import type {
  LinkMethod,
  PublicLinkedWallet,
} from './entity-wallet-links.contract';
import { PUBLIC_LINKS_SQL } from './entity-wallet-links.sql';
import { canonicalActionId } from '../proposals/proposal-votes.service';

/** A stored timestamp as the API returns it, or null when it is not set. */
export const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** An action as every wallet-link response names it. */
export const actionSummary = (row: { ref: string; title: string | null }) => ({
  ref: row.ref,
  id: canonicalActionId(row.ref),
  title: row.title,
});

/** Links in force for the public profile: Linked, or Last confirmed after 12 months. */
export async function readPublicLinks(
  m: Pick<EntityManager, 'query'>,
  entityId: string,
  network: string,
): Promise<PublicLinkedWallet[]> {
  const rows = await m.query<
    Array<{
      id: string;
      stakeAddress: string;
      ref: string;
      title: string | null;
      method: LinkMethod;
      provedAt: Date;
      old: boolean;
      sharedWithActions: number;
    }>
  >(PUBLIC_LINKS_SQL, [entityId, network]);
  return rows.map((row) => ({
    id: row.id,
    stakeAddress: row.stakeAddress,
    action: actionSummary(row),
    method: row.method,
    state: row.old ? 'last_confirmed' : 'linked',
    provedAt: new Date(row.provedAt).toISOString(),
    sharedWithActions: row.sharedWithActions,
  }));
}
