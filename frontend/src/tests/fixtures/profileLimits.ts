// Copy of backend/src/common/profile-limits.ts for frontend tests. The frontend
// image is built without the backend tree, so tests must not import it directly;
// src/tests/build/profileLimitsFixture.test.ts keeps this copy in step.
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
  metadataBytes: 1024 * 1024,
  anchorUrlBytes: 128,
  characterCounting: 'utf16' as const,
  urlSchemes: ['https:', 'ipfs:'] as const,
});
