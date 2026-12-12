import { METADATA_MAX_BYTES, METADATA_URL_MAX_BYTES } from './metadata-limits';

export const PROFILE_LIMITS = Object.freeze({
  nameCharacters: 80,
  statementCharacters: 1000,
  linkLabelCharacters: 80,
  linksPerKind: 7,
  linkUrlCharacters: 2048,
  emailCharacters: 254,
  bioCharacters: 1000,
  imageBytes: 5_000_000,
  imageMimeTypes: ['image/jpeg', 'image/png'] as const,
  metadataBytes: METADATA_MAX_BYTES,
  anchorUrlBytes: METADATA_URL_MAX_BYTES,
  characterCounting: 'utf16' as const,
  urlSchemes: ['https:', 'ipfs:'] as const,
});
