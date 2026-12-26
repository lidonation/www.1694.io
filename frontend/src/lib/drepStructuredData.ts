import {
  profileKind,
  profilePrimaryId,
} from '@/components/profiles/profileStates';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import type { SingleDRep } from '../../types/api';
import { isVotingOptionView } from './drepDisplay';
import {
  drepListName,
  drepPictureSrc,
  isUnprovenMetadata,
} from './drepListIdentity';
import { entityKinds } from './entityDirectory';
import { authoredProfileName, profileSummary } from './profileIdentity';
import { metadataText } from './profileMetadataMerge';
import { profileCanonicalPath, profileLookupId } from './profileRoute';
import { profileTabPath } from './profileTabs';
import { publicMetadataUrl } from './publicMetadataUrl';
import { publicOrigin } from './publicMetadata';
import type { GraphNode, ListedPage } from './webpageStructuredData';

/**
 * One `@id` per DRep, the same in every language and for every form of its ID.
 * Null for an automatic voting option and for an ID that is not a credential.
 */
export function drepNodeId(view: string): string | null {
  if (isVotingOptionView(view)) return null;
  const id = profileLookupId(view);
  return id && `${publicOrigin()}${profileTabPath(id)}#drep`;
}

// DRep metadata does not say whether it describes a person or an organisation.
// Only a linked entity record does.
function drepType(drep: SingleDRep) {
  const kind = entityKinds.find((known) => known === drep.entity?.kind);
  return kind && kind !== 'person' ? 'Organization' : 'Person';
}

/**
 * The person or organisation a profile is about. Null for an automatic voting
 * option, and when the document the DRep published could not be read or does
 * not match its on-chain hash.
 */
export function drepSubject(drep: SingleDRep): GraphNode | null {
  if (profileKind(drep) === 'automatic' || drep.unverified_name) return null;
  const document = drep.metadata?.json_metadata;
  if (!document && (drep.metadata_url || drep.metadata?.url)) return null;
  // The read can fail before the record's metadata address is known.
  if (['invalid', 'unavailable'].includes(drep.metadata_status ?? ''))
    return null;
  const id = drep.view && drepNodeId(drep.view);
  if (!id) return null;
  const name = authoredProfileName(drep);
  const identifier = profilePrimaryId(drep);
  const references: unknown = document?.body?.references;
  const links = (Array.isArray(references) ? references : []).flatMap(
    (reference) => publicMetadataUrl(metadataText(reference?.uri)) ?? [],
  );
  return {
    '@type': drepType(drep),
    '@id': id,
    name,
    // Search engines need one of the two names. The ID is the only one an
    // unnamed DRep has.
    alternateName: name ? undefined : identifier,
    description: profileSummary(drep),
    image: drepPictureSrc(metadataText(document?.body?.image?.contentUrl)),
    identifier,
    sameAs: [...new Set(links)],
  };
}

type DirectoryRow = {
  view: string;
  given_name?: string | null;
  metadataStatus?: unknown;
};

/** What a directory row shows as a name we can stand behind, or null. */
function listedName(
  row: DirectoryRow,
  automaticNames: { abstain: string; noConfidence: string },
) {
  if (row.view === AutomatedVotingOptionDelegationId.abstain)
    return automaticNames.abstain;
  if (row.view === AutomatedVotingOptionDelegationId.no_confidence)
    return automaticNames.noConfidence;
  return isUnprovenMetadata(row.metadataStatus)
    ? null
    : drepListName(row.given_name);
}

/** A row of the DRep directory, for `listGraph()`. */
export const drepListItem = (
  row: DirectoryRow,
  automaticNames: { abstain: string; noConfidence: string },
): ListedPage => ({
  name: listedName(row, automaticNames),
  path: profileCanonicalPath(row.view),
});
