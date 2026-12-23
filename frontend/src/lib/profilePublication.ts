import { checkTxExists } from '@/services/requests/checkTxExists';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';

const LOOKUP_TIMEOUT_MS = 15_000;

async function bounded<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Status unavailable')),
          LOOKUP_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}

/** Where a sent profile update is looked up: the chain, then the DRep index. */
export const publishedProfileSources = {
  chain: (hash: string) => bounded(checkTxExists(hash)),
  metadata: async (id: string) => {
    const data = await bounded(getSingleDRepViaVoterId(id));
    return typeof data?.metadata?.hash === 'string' ? data.metadata.hash : null;
  },
};
