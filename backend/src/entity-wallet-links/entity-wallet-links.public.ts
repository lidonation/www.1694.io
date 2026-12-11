import { Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  readActionSummaries,
  sharedReturnCounts,
  type ActionSummary,
} from '../governance-actions/action-summaries';
import type { GatewayActions } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type {
  LinkMethod,
  PublicLinkedWallet,
} from './entity-wallet-links.contract';
import { PUBLIC_LINKS_SQL } from './entity-wallet-links.sql';
import { canonicalActionId } from '../proposals/proposal-votes.service';

const logger = new Logger('EntityWalletLinks');

/** A stored timestamp as the API returns it, or null when it is not set. */
export const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** An action as every wallet-link response names it. */
export const actionSummary = (row: { ref: string; title: string | null }) => ({
  ref: row.ref,
  id: canonicalActionId(row.ref),
  title: row.title,
});

/** What the gateway says about the actions an answer names. */
export interface ActionDisplay {
  /** Null for an action the ledger does not have. */
  summary(ref: string): ActionSummary | null;
  title(ref: string): string | null;
  /** The other actions returning a deposit to this action's return address; null when the gateway could not say. */
  shared(ref: string): number | null;
}

const unknownActions: ActionDisplay = {
  summary: () => null,
  title: () => null,
  shared: () => 0,
};

const unavailableActions: ActionDisplay = {
  ...unknownActions,
  shared: () => null,
};

/** Throws when the gateway cannot answer, so a check that needs the action fails loudly. */
export async function readActionDisplay(
  gateway: GatewayActions,
  refs: string[],
  { anchors = true }: { anchors?: boolean } = {},
): Promise<ActionDisplay> {
  if (!refs.length) return unknownActions;
  const summaries = await readActionSummaries(gateway, refs, null, {
    anchors,
  });
  const counts = await sharedReturnCounts(gateway, [
    ...new Set(
      [...summaries.values()].flatMap((s) =>
        s.returnAddress === null ? [] : [s.returnAddress],
      ),
    ),
  ]);
  const summary = (ref: string) => summaries.get(ref.toLowerCase()) ?? null;
  return {
    summary,
    title: (ref) => summary(ref)?.title ?? null,
    shared: (ref) => {
      const address = summary(ref)?.returnAddress;
      return address ? (counts.get(address) ?? 1) - 1 : 0;
    },
  };
}

/** For display only: a gateway failure leaves every action untitled and is logged. */
export async function readActionDisplayOrUnknown(
  gateway: GatewayActions,
  refs: string[],
): Promise<ActionDisplay> {
  try {
    return await readActionDisplay(gateway, refs);
  } catch (error) {
    logger.warn(`Action titles unavailable (${gatewayFailureReason(error)})`);
    return unavailableActions;
  }
}

export type PublicLinkRow = {
  id: string;
  stakeAddress: string;
  ref: string;
  method: LinkMethod;
  provedAt: Date;
  old: boolean;
};

export const readPublicLinkRows = (
  m: Pick<EntityManager, 'query'>,
  entityId: string,
  network: string,
) => m.query<PublicLinkRow[]>(PUBLIC_LINKS_SQL, [entityId, network]);

export const publicLinks = (
  rows: PublicLinkRow[],
  actions: ActionDisplay,
): PublicLinkedWallet[] =>
  rows.map((row) => ({
    id: row.id,
    stakeAddress: row.stakeAddress,
    action: actionSummary({ ref: row.ref, title: actions.title(row.ref) }),
    method: row.method,
    state: row.old ? 'last_confirmed' : 'linked',
    provedAt: new Date(row.provedAt).toISOString(),
    sharedWithActions: actions.shared(row.ref),
  }));

/** Links in force for the public profile: Linked, or Last confirmed after 12 months. */
export async function readPublicLinks(
  m: Pick<EntityManager, 'query'>,
  entityId: string,
  network: string,
  gateway: GatewayActions,
): Promise<PublicLinkedWallet[]> {
  const rows = await readPublicLinkRows(m, entityId, network);
  return publicLinks(
    rows,
    await readActionDisplayOrUnknown(
      gateway,
      rows.map((row) => row.ref),
    ),
  );
}
