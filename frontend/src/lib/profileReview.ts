import {
  metadataDocumentHash,
  profileMetadataDocument,
} from './profileMetadataMerge';
import type { ProfileDraft, ProfileDraftScope } from './profileDraft';
import type {
  PreparedProfileReview,
  ProfileReviewRow,
  ReviewDocument,
} from './profileReview.types';

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable);
  if (!record(value)) return value;
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  if (keys.length === 1 && keys[0] === '@value')
    return comparable(value['@value']);
  return Object.fromEntries(keys.map((key) => [key, comparable(value[key])]));
}

export function reviewDocument(
  draft: ProfileDraft,
  published: unknown,
): ReviewDocument {
  return profileMetadataDocument(
    draft.values,
    draft.sourceDocument ?? (record(published) ? published : undefined),
  );
}

const standardFields = [
  'givenName',
  'image',
  'objectives',
  'motivations',
  'qualifications',
  'bio',
  'email',
  'paymentAddress',
];

export function profileReviewRows(
  before: unknown,
  after: unknown,
  localPicture = false,
): ProfileReviewRow[] {
  const oldBody = record(before) && record(before.body) ? before.body : {};
  const newBody = record(after) && record(after.body) ? after.body : {};
  const keys = [
    ...new Set([
      ...standardFields,
      ...Object.keys(oldBody),
      ...Object.keys(newBody),
    ]),
  ]
    .filter((key) => key !== 'references')
    .sort();
  const rows: ProfileReviewRow[] = keys.map((key) => ({
    key,
    before: oldBody[key],
    after: newBody[key],
    changed:
      (key === 'image' && localPicture) ||
      (!(blankReviewValue(oldBody[key]) && blankReviewValue(newBody[key])) &&
        JSON.stringify(comparable(oldBody[key])) !==
          JSON.stringify(comparable(newBody[key]))),
  }));
  const oldLinks = Array.isArray(oldBody.references) ? oldBody.references : [];
  const newLinks = Array.isArray(newBody.references) ? newBody.references : [];
  for (let i = 0; i < Math.max(oldLinks.length, newLinks.length); i++)
    rows.push({
      key: `references.${i}`,
      before: oldLinks[i],
      after: newLinks[i],
      changed:
        !(blankReviewValue(oldLinks[i]) && blankReviewValue(newLinks[i])) &&
        JSON.stringify(comparable(oldLinks[i])) !==
          JSON.stringify(comparable(newLinks[i])),
    });
  const oldEnvelope = record(before) ? before : {};
  const newEnvelope = record(after) ? after : {};
  for (const key of [
    ...new Set([...Object.keys(oldEnvelope), ...Object.keys(newEnvelope)]),
  ].sort()) {
    if (['body', 'authors', 'hashAlgorithm', '@context'].includes(key))
      continue;
    rows.push({
      key: `document.${key}`,
      before: oldEnvelope[key],
      after: newEnvelope[key],
      changed:
        JSON.stringify(comparable(oldEnvelope[key])) !==
        JSON.stringify(comparable(newEnvelope[key])),
    });
  }
  if (
    JSON.stringify(comparable(oldEnvelope['@context'])) !==
      JSON.stringify(comparable(newEnvelope['@context'])) &&
    oldEnvelope['@context'] !== undefined
  )
    rows.push({
      key: 'document.@context',
      before: oldEnvelope['@context'],
      after: newEnvelope['@context'],
      changed: true,
    });
  return rows;
}

/**
 * True when a review value has nothing to show (missing, blank text, or empty
 * list/object). A JSON-LD `@type` alone is not content: an empty link is blank.
 */
export function blankReviewValue(value: unknown): boolean {
  const normalized = comparable(value);
  if (normalized === undefined || normalized === null) return true;
  if (typeof normalized === 'string') return !normalized.trim();
  if (Array.isArray(normalized))
    return normalized.every((item) => blankReviewValue(item));
  if (record(normalized))
    return Object.entries(normalized).every(
      ([key, item]) => key === '@type' || blankReviewValue(item),
    );
  return false;
}

export function reviewValue(value: unknown): string {
  const normalized = comparable(value);
  if (typeof normalized === 'string') return normalized;
  if (normalized === undefined) return '—';
  return JSON.stringify(normalized, null, 2);
}

export function prepareProfileReview(
  scope: ProfileDraftScope,
  draft: ProfileDraft,
  document: ReviewDocument,
): PreparedProfileReview {
  return {
    scope,
    draft,
    document,
    hash: metadataDocumentHash(document),
  };
}
