type MetadataBody = Record<string, unknown> & { image?: unknown };

/**
 * Public DRep profile fields read from a CIP-119 document. Shared by the
 * indexed and gateway profile readers so both return the same contract.
 */
export function drepProfileFields(jsonMetadata: unknown) {
  const body = (jsonMetadata as { body?: MetadataBody } | null | undefined)
    ?.body;
  const image = body?.image as { contentUrl?: unknown } | null | undefined;
  return {
    given_name: body?.givenName || null,
    image_url: image?.contentUrl || null,
    payment_address: body?.paymentAddress || null,
    objectives: body?.objectives || null,
    motivations: body?.motivations || null,
    qualifications: body?.qualifications || null,
  };
}
