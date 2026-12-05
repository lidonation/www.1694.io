import type { EntityManager } from 'typeorm';
import type {
  LinkMethod,
  PublicLinkedWallet,
} from './entity-wallet-links.contract';
import { PUBLIC_LINKS_SQL } from './entity-wallet-links.sql';
import { canonicalActionId } from '../proposals/proposal-votes.service';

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
    action: {
      ref: row.ref,
      id: canonicalActionId(row.ref),
      title: row.title,
    },
    method: row.method,
    state: row.old ? 'last_confirmed' : 'linked',
    provedAt: new Date(row.provedAt).toISOString(),
    sharedWithActions: row.sharedWithActions,
  }));
}
