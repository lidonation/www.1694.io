import {
  CIP_100,
  CIP_108,
  CIP_119,
  createDREPContext,
} from './drepActions/jsonContext';
import { generateJsonld } from './generateJSONLD';
import { blake2bHex } from 'blakejs';
import { getExternalMetadata } from '@/services/requests/postExternalMetadataUrl';
import { getItemFromLocalStorage, setItemToLocalStorage } from './localStorage';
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

export const submitMetadata = async (
  metadataKeys: string[],
  data: any[],
  loginSignTransaction: () => Promise<any>,
  vkeys?: any,
) => {
  try {
    let currentVKeys = vkeys;
    const dynamicDREPContext = createDREPContext(metadataKeys);
    const jsonLdData = await generateMetadataBody({
      data: data as any,
      standardReference: CIP_119,
    });
    // Sign metadata transaction if vkeys are not provided
    if (!currentVKeys) {
      // Check for keys in local storage
      const storedVKeys = getItemFromLocalStorage('signatures');
      if (storedVKeys) {
        const { signature, key: vkey } = storedVKeys;
        currentVKeys = {
          vkey,
          signature,
        };
      } else {
        const { signature, key: vkey } = await loginSignTransaction();
        currentVKeys = {
          vkey,
          signature,
        };
        // Optionally store vkeys in local storage for future use
        setItemToLocalStorage('signatures', currentVKeys);
      }
    }
    const { jsonHash, jsonld } = await getJSONLDFromData({
      body: jsonLdData,
      context: dynamicDREPContext,
      cip: CIP_119,
      vkeys: currentVKeys,
      isPreprocessed: true,
    });

    return {
      jsonHash,
      jsonld,
    };
  } catch (error) {
    console.error(error);
    throw new Error(error);
  }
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
