import type { ConstitutionTextResult } from '@/services/requests/getConstitutionText';
import type {
  ConstitutionVersion,
  ConstitutionView,
} from './constitutionHistory';
import { constitutionPath } from './constitutionReader';
import { actionAnchorLink } from './governanceActionAnchor';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

/**
 * One `@id` per version, the same in every language. Not the source address:
 * the same document can be proposed again after it expired.
 */
export function constitutionNodeId(versionId: string): string {
  const query = new URLSearchParams({ version: versionId });
  return `${publicOrigin()}${constitutionPath}?${query}#constitution`;
}

/** Null unless the ledger confirms which version is in force. */
function legalForce(versionId: string, { currentId }: ConstitutionView) {
  if (currentId === null) return null;
  return versionId === currentId
    ? 'https://schema.org/InForce'
    : 'https://schema.org/NotInForce';
}

/**
 * The constitution version a page shows, or null when its text was not read or
 * is not the one whose hash is on chain.
 */
export function constitutionSubject(
  version: ConstitutionVersion | undefined,
  view: ConstitutionView,
  result: ConstitutionTextResult | undefined,
): GraphNode | null {
  if (!version?.anchor || !result?.text || result.textCheck !== 'match')
    return null;
  return {
    '@type': 'Legislation',
    '@id': constitutionNodeId(version.id),
    name: version.name,
    // A version without a number of its own goes by its governance action.
    version: version.id === version.actionId ? null : version.id,
    url: actionAnchorLink(version.anchor.url)?.href,
    identifier: {
      '@type': 'PropertyValue',
      propertyID: 'blake2b-256',
      value: version.anchor.hash,
    },
    inLanguage: 'en',
    // The rules are Cardano's own, not those of a state.
    legislationJurisdiction: 'Cardano',
    legislationLegalForce: legalForce(version.id, view),
    hasPart: result.text.parts.flatMap(({ title }) =>
      title ? [{ '@type': 'Legislation', name: title }] : [],
    ),
  };
}
