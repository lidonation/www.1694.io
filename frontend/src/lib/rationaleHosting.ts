import { buildVoteRationaleDocument } from '@/lib/buildVoteRationaleDocument';
import { ProfileHosting } from '@/lib/profileHosting';

/** Hosts a plain-text vote rationale as a CIP-100 document on IPFS. */
export function rationaleHosting(
  text: string,
  upload: (metadataText: string) => Promise<string>,
  current: () => boolean = () => true,
) {
  return new ProfileHosting(
    { values: { comment: text }, baseHash: null, savedAt: Date.now() },
    {
      current,
      build: () => buildVoteRationaleDocument(text),
      image: async () => {
        throw new Error('Rationales are text only');
      },
      check: async () => {
        throw new Error('Rationales use IPFS');
      },
      upload,
    },
  );
}

/** Maps a failed rationale upload's HTTP status to its votingCenter.rationale message key. */
export function rationalePublicationProblem(
  status: number | undefined,
): 'closed' | 'session' | 'uploadFailed' {
  if (status === 404) return 'closed';
  if (status === 401 || status === 403) return 'session';
  return 'uploadFailed';
}
