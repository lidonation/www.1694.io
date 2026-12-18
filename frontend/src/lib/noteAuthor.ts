import { profileLookupId } from './profileRoute';
import { profileDisplayName } from './drepDisplay';
import { drepMediaUrl } from './drepListIdentity';
import { metadataText } from './profileMetadataMerge';
import { isRecordId } from '@/services/requests/getNoteDetail';
import type { SingleDRep } from '../../types/api';

export type NoteAuthorProfile = {
  id: string;
  profileId: number | null;
  name: string;
  publishedName?: string | null;
  image?: string | null;
};

/** Do not replace the profile proxy's identity check with trust in a response name. */
export function noteAuthorFromDRep(
  drepid: string,
  drep: SingleDRep,
): (NoteAuthorProfile & { profileId: number }) | null {
  const expected = profileLookupId(drepid);
  if (
    !expected ||
    expected !== profileLookupId(drep.view) ||
    !isRecordId(drep.drep_id)
  )
    return null;
  const body = drep.metadata?.json_metadata?.body as
    { givenName?: unknown; dRepName?: unknown } | undefined;
  const publishedName =
    [body?.givenName, body?.dRepName, drep.drep_name]
      .map((value) => metadataText(value)?.trim())
      .find(Boolean) ?? null;
  const image = drep.metadata?.json_metadata?.body?.image as
    { contentUrl?: unknown } | undefined;
  return {
    id: drep.view,
    profileId: drep.drep_id,
    name: profileDisplayName(drep, drepid),
    publishedName,
    // DRep-chosen hosts are never contacted by readers' browsers.
    image: drepMediaUrl(metadataText(image?.contentUrl)),
  };
}
