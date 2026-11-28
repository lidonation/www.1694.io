import { z } from 'zod';
import {
  Address,
  BaseAddress,
  EnterpriseAddress,
  PointerAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { PROFILE_LIMITS as L } from './profile-limits';

const text = (max?: number, required = false) =>
  z
    .union([
      z.string(),
      z.looseObject({
        '@value': z.string(),
        '@language': z.string().optional(),
      }),
    ])
    .superRefine((input, ctx) => {
      const value = typeof input === 'string' ? input : input['@value'];
      if (required && !value.trim())
        ctx.addIssue({ code: 'custom', message: 'Must not be blank' });
      if (max !== undefined && value.length > max)
        ctx.addIssue({
          code: 'custom',
          message: `Must be at most ${max} UTF-16 characters`,
        });
    });
const valueOf = (input: string | { '@value': string }) =>
  typeof input === 'string' ? input : input['@value'];
export const profileUrlSchema = text(L.linkUrlCharacters).refine((input) => {
  const value = valueOf(input);
  try {
    const url = new URL(value);
    return (
      L.urlSchemes.includes(url.protocol as 'https:' | 'ipfs:') &&
      value.slice(0, url.protocol.length + 2).toLowerCase() ===
        `${url.protocol}//` &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !Array.from(value).some(
        (character) =>
          /\s/.test(character) ||
          character.charCodeAt(0) < 32 ||
          character.charCodeAt(0) === 127,
      )
    );
  } catch {
    return false;
  }
}, 'Use an absolute https:// or ipfs:// URL without credentials');

const paymentAddress = text().refine((input) => {
  const value = valueOf(input);
  if (!value) return true;
  try {
    const address = Address.from_bech32(value);
    const explicit = process.env.AUTH_NETWORK_ID;
    const host = new URL(
      process.env.BLOCKFROST_NETWORK_URL || 'https://unset.invalid',
    ).hostname;
    let network: number | undefined;
    if (explicit === '0' || explicit === '1') network = Number(explicit);
    else if (host === 'cardano-mainnet.blockfrost.io') network = 1;
    else if (
      [
        'cardano-preview.blockfrost.io',
        'cardano-preprod.blockfrost.io',
      ].includes(host)
    )
      network = 0;
    return (
      address.network_id() === network &&
      value.startsWith(network === 1 ? 'addr1' : 'addr_test1') &&
      Boolean(
        BaseAddress.from_address(address) ||
        EnterpriseAddress.from_address(address) ||
        PointerAddress.from_address(address),
      )
    );
  } catch {
    return false;
  }
}, 'Use a Bech32 payment address for this network');
const reference = z.looseObject({
  '@type': z.enum(['Link', 'Other', 'Identity']).optional(),
  label: text(L.linkLabelCharacters, true),
  uri: profileUrlSchema,
});
const references = z.array(reference).superRefine((refs, ctx) => {
  const identities = refs.filter((ref) => ref['@type'] === 'Identity').length;
  if (identities > L.linksPerKind || refs.length - identities > L.linksPerKind)
    ctx.addIssue({
      code: 'custom',
      message: `At most ${L.linksPerKind} links of each kind`,
    });
});
const profileDocumentSchema = z.looseObject({
  body: z.looseObject({
    givenName: text(L.nameCharacters, true),
    objectives: text(L.statementCharacters).optional(),
    motivations: text(L.statementCharacters).optional(),
    qualifications: text(L.statementCharacters).optional(),
    bio: text(L.bioCharacters).optional(),
    email: text(L.emailCharacters)
      .refine(
        (input) =>
          !valueOf(input) || z.email().safeParse(valueOf(input)).success,
        'Use a valid email address',
      )
      .optional(),
    paymentAddress: paymentAddress.optional(),
    references: references.optional(),
    image: z
      .looseObject({
        contentUrl: profileUrlSchema,
        sha256: text().optional(),
      })
      .optional(),
  }),
});

// The existing save route also pins vote rationales. Keep that narrow caller
// without allowing profile properties to opt out of profile validation.
const voteRationaleSchema = z.looseObject({
  '@context': z.looseObject({
    CIP100: z.literal(
      'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#',
    ),
    body: z.looseObject({ '@id': z.literal('CIP100:body') }),
  }),
  hashAlgorithm: z.literal('blake2b-256'),
  body: z.strictObject({ comment: text() }),
});

// Validate the shape without returning its reordered clone: the owner's hash
// covers JSON.stringify of the original document, including property order.
export const profileMetadataSchema = z
  .record(z.string(), z.unknown())
  .superRefine((doc, ctx) => {
    if (Buffer.byteLength(JSON.stringify(doc), 'utf8') > L.metadataBytes) {
      ctx.addIssue({
        code: 'custom',
        message: `Metadata must be at most ${L.metadataBytes} UTF-8 bytes`,
      });
      return;
    }
    if (voteRationaleSchema.safeParse(doc).success) return;
    const result = profileDocumentSchema.safeParse(doc);
    if (!result.success)
      for (const issue of result.error.issues) ctx.addIssue({ ...issue });
  });
