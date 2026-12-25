import { entityNodeId } from './entityStructuredData';
import type { Grant } from './grantRecord';
import type { MboGroupDetail } from './mboGroupDetail';
import { mboGroupNodeId } from './mboStructuredData';
import {
  proposalPath,
  proposalTitle,
  type ProposalDetail,
  type ProposalRecord,
} from './proposalDetail';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/** One `@id` per proposal, the same in every language. */
export const proposalNodeId = (id: string) =>
  `${publicOrigin()}${proposalPath(id)}#proposal`;

/** A grant is closed only after it was awarded. An unknown state proves nothing. */
const awardedStates: readonly Grant['status']['state'][] = [
  'awarded',
  'in-progress',
  'complete',
  'closed',
];

/** What our grant sources write when they do not name the grantee. */
const unnamedGrantee = /^(?:n\/a|\(not published\))$/i;

/** The grant a committee awarded, or undefined when the record shows none. */
function awardedGrant(record: ProposalRecord) {
  const { kind, grant, onchain } = record;
  if (kind !== 'grant' || !grant) return undefined;
  if (!awardedStates.includes(grant.status.state)) return undefined;
  // Never `requested`: asking for an amount is not receiving it.
  const awarded = onchain?.awarded;
  return {
    '@type': 'MonetaryGrant',
    name: grant.programme,
    funder: { '@type': 'Organization', name: grant.committee },
    // The record does not say whether the grantee is a person or an organisation.
    fundedItem: unnamedGrantee.test(grant.grantee) ? undefined : grant.grantee,
    ...(awarded &&
      'value' in awarded && {
        amount: {
          '@type': 'MonetaryAmount',
          currency: awarded.unit,
          value: awarded.value,
        },
      }),
  };
}

/**
 * The budget proposal a page is about. `group` is the identity from the group's
 * own record, or undefined when that could not be read: only it tells which
 * `@id` the group has.
 */
export function proposalSubject(
  id: string,
  detail: ProposalDetail,
  group?: MboGroupDetail['identity'],
): GraphNode {
  const { record } = detail;
  return {
    '@type': 'CreativeWork',
    '@id': proposalNodeId(record?.id ?? id),
    name: proposalTitle(detail),
    creator: record?.entity && { '@id': entityNodeId(record.entity.slug) },
    // The group can run the round, administer it or receive the money.
    mentions: group && { '@id': mboGroupNodeId(group) },
    funding: record && awardedGrant(record),
  };
}
