import {
  CIP_100,
  CIP_108,
  CIP_119,
  createDREPContext,
} from './drepActions/jsonContext';
import { generateJsonld } from './generateJSONLD';
import { blake2bHex } from 'blakejs';
import { getExternalMetadata } from '@/services/requests/postExternalMetadataUrl';
import { renderJsonLdValue } from './utils';
import { createRowId } from './createRowId';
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

export const processExternalMetadata = async ({ metadataUrl }) => {
  const res = await getExternalMetadata({
    metadataUrl,
  });
  const jsonLdData = res;
  const jsonHash = blake2bHex(JSON.stringify(jsonLdData), undefined, 32);
  const modifiedJson = renderJSONLDToJSONArr(jsonLdData);
  return {
    jsonLdData,
    modifiedJson,
    jsonHash,
  };
};
export const renderJSONLDToJSON = (jsonld: any) => {
  const modifiedJsonArr = renderJSONLDToJSONArr(jsonld);
  const modifiedMetadata = modifiedJsonArr.reduce((acc, item) => {
    acc[item.key] = item.value;
    return acc;
  }, {});
  return modifiedMetadata;
};
export const renderJSONLDToJSONArr = (jsonld: any) => {
  const modifiedJsonArr = Object.entries(jsonld.body).map(
    ([key, value]: any[]) => {
      const valueString = renderJsonLdValue(value);
      return {
        id: createRowId(),
        key: key,
        value: valueString,
      };
    },
  );
  if (jsonld?.body?.image) {
    const imageJson = {
      id: createRowId(),
      key: 'image',
      value: {
        contentUrl: jsonld.body.image.contentUrl,
        sha256: jsonld.body.image.sha256,
      },
    };
    modifiedJsonArr.map((item) => {
      if (item.key === 'image') {
        item.value = imageJson.value;
      }
    });
  }
  if (jsonld?.body?.references) {
    const referencesJson = jsonld.body.references.map((ref) => {
      return {
        id: createRowId(),
        key: ref.label?.['@value'] || ref.label,
        value: ref.uri?.['@value'] || ref.uri,
      };
    });
    modifiedJsonArr.map((item) => {
      if (item.key === 'references') {
        item.value = referencesJson;
      }
    });
  }

  return modifiedJsonArr;
};

/** Plain field values of a published document: the starting point of a draft. */
export const profileValuesFromMetadata = (
  jsonld: any,
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries<any>(jsonld?.body ?? {})) {
    if (key === 'image')
      values.image = {
        contentUrl: renderJsonLdValue(value?.contentUrl),
        sha256: renderJsonLdValue(value?.sha256),
      };
    else if (key === 'references')
      values.references = (Array.isArray(value) ? value : []).map((ref) => ({
        label: ref.label?.['@value'] || ref.label,
        uri: ref.uri?.['@value'] || ref.uri,
      }));
    else values[key] = renderJsonLdValue(value);
  }
  return values;
};

/**
 * Builds the document to publish from plain field values. It asks the wallet
 * for nothing: `authors` is optional in CIP-100 and is published empty.
 */
export const buildProfileDocument = async (values: Record<string, unknown>) =>
  getJSONLDFromData({
    body: generateMetadataBody({
      data: { ...values },
      standardReference: CIP_119,
    }),
    context: createDREPContext(Object.keys(values)),
    cip: CIP_119,
    isPreprocessed: true,
  });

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
