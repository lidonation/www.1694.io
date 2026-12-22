import { CIP_100, CIP_108, CIP_119 } from './drepActions/jsonContext';
import { generateJsonld } from './generateJSONLD';
import { blake2bHex } from 'blakejs';
import {
  mergeProfileMetadata,
  profileMetadataDocument,
  metadataDocumentHash,
} from './profileMetadataMerge';
type StandardReference = typeof CIP_100 | typeof CIP_108 | typeof CIP_119;

type MetadataConfig = {
  data: Record<string, unknown>;
  standardReference: StandardReference;
};

/**
 * Generates the metadata body based on the provided configuration.
 *
 * @param {MetadataConfig} config - The configuration object containing
 * the data and standard reference.
 * @returns {Object} - The generated metadata body.
 */
export const generateMetadataBody = ({
  data,
  standardReference,
}: MetadataConfig) => {
  const filteredData = Object.entries(data).map(([key, value]) => [
    standardReference + key,
    value,
  ]);
  if (typeof data?.references === 'string') {
    data.references = JSON.parse(data.references);
  }
  const references = data?.references
    ? (data.references as Array<{ uri?: string; label: string }>)
        .filter((link) => link.uri)
        .map((link) => ({
          '@type': 'Other',
          [`${CIP_100}reference-label`]: link.label || 'Label',
          [`${CIP_100}reference-uri`]: link.uri,
        }))
    : undefined;

  const body = Object.fromEntries(filteredData);

  if (data?.references) {
    body[`${standardReference}references`] = references;
  }
  return body;
};

/** Plain field values of a published document: the starting point of a draft. */
export const profileValuesFromMetadata = (
  jsonld: any,
): Record<string, unknown> => {
  return mergeProfileMetadata(jsonld?.body ?? {}, {});
};

/**
 * Builds the document to publish from plain field values. It asks the wallet
 * for nothing: `authors` is optional in CIP-100 and is published empty.
 */
export const buildProfileDocument = async (
  values: Record<string, unknown>,
  source?: Record<string, unknown> | null,
) => {
  const jsonld = profileMetadataDocument(values, source);
  return { jsonld, jsonHash: metadataDocumentHash(jsonld) };
};

export const getJSONLDFromData = async ({
  body,
  context,
  cip,
  vkeys,
  isPreprocessed,
}: {
  body: any;
  context: any;
  cip: StandardReference;
  isPreprocessed?: boolean;
  vkeys?: { vkey: string; signature: string };
}) => {
  let jsonLdData = body;
  if (!isPreprocessed) {
    jsonLdData = await generateMetadataBody({
      data: body as any,
      standardReference: cip,
    });
  }
  const jsonld = await generateJsonld(jsonLdData, context, cip, vkeys);
  //generate corresponding hash
  const jsonHash = blake2bHex(JSON.stringify(jsonld), undefined, 32);
  return {
    jsonld,
    jsonHash,
  };
};
