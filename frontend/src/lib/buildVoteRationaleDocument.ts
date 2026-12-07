import { CIP_100, createDRepVoteContext } from './drepActions/voteContext';
import { getJSONLDFromData } from './metadataProcessor';

export async function buildVoteRationaleDocument(comment: string) {
  const context = createDRepVoteContext(['comment']);
  const { jsonld } = await getJSONLDFromData({
    body: { comment },
    context: { ...context, '@language': null },
    cip: CIP_100,
  });
  return jsonld;
}
