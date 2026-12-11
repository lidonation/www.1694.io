import { z } from 'zod';
import { blake2bHex } from 'blakejs';
import { createDREPContext } from './drepActions/jsonContext';
import {
  isProfileLink,
  isProfilePaymentAddress,
} from './profileMetadataValidation';
import type { ProfileDraftValues } from './profileDraft';
import type { ProfileLimits } from './profileLimits';
import type {
  ProfileMetadataDocument,
  ProfileMetadataIssue,
  ProfileMetadataResult,
} from './profileMetadata.types';

export const mergeProfileMetadata = (
  base: ProfileDraftValues,
  changes: ProfileDraftValues,
): ProfileDraftValues => ({ ...base, ...changes });

export function metadataText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    '@value' in value &&
    typeof value['@value'] === 'string'
  )
    return value['@value'];
  return undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * A kept source context gains a term for each body field it does not define,
 * so fields added while editing stay meaningful as JSON-LD. Existing terms,
 * and contexts with a vocabulary or of another shape, are left untouched.
 */
function contextWithBodyTerms(context: unknown, keys: string[]) {
  if (!isRecord(context) || !isRecord(context.body)) return context;
  const terms = context.body['@context'];
  if (!isRecord(terms) || '@vocab' in terms) return context;
  const generated = (
    createDREPContext(keys).body as { '@context': Record<string, unknown> }
  )['@context'];
  const missing = Object.fromEntries(
    keys
      .filter((key) => !key.startsWith('@') && !(key in terms))
      .map((key) => [key, generated[key]]),
  );
  if (!Object.keys(missing).length) return context;
  return {
    ...context,
    body: { ...context.body, '@context': { ...terms, ...missing } },
  };
}

export function profileMetadataDocument(
  values: ProfileDraftValues,
  source?: Record<string, unknown> | null,
): ProfileMetadataDocument {
  const keys = Object.keys(values);
  const document: ProfileMetadataDocument = {
    '@context': createDREPContext(keys),
    hashAlgorithm: 'blake2b-256',
    ...source,
    body: mergeProfileMetadata(values, {}),
    authors: [],
  };
  if (source && '@context' in source)
    document['@context'] = contextWithBodyTerms(source['@context'], keys);
  return document;
}

export function profileMetadataEnvelope(document: Record<string, unknown>) {
  const { body: _body, authors: _authors, ...envelope } = document;
  return envelope;
}

/** Adds a hosted picture to an already reviewed document, keeping its envelope. */
export function withProfileImage<T extends ProfileMetadataDocument>(
  document: T,
  image: unknown,
): T {
  const body = { ...document.body, image };
  return {
    ...document,
    '@context': contextWithBodyTerms(document['@context'], Object.keys(body)),
    body,
  };
}

export function metadataDocumentHash(document: ProfileMetadataDocument) {
  return blake2bHex(JSON.stringify(document), undefined, 32);
}

export function profileMetadataIssues(
  document: unknown,
  limits: ProfileLimits,
  network: number,
): ProfileMetadataIssue[] {
  const issues: ProfileMetadataIssue[] = [];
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
        const value = metadataText(input)!;
        if (required && !value.trim())
          ctx.addIssue({ code: 'custom', message: 'Must not be blank' });
        if (max !== undefined && value.length > max)
          ctx.addIssue({
            code: 'custom',
            message: `Must be at most ${max} UTF-16 characters`,
          });
      });
  const url = text(limits.linkUrlCharacters).refine(
    (value) => isProfileLink(metadataText(value)!, limits.urlSchemes),
    'Use an absolute https:// or ipfs:// URL without credentials',
  );
  const reference = z.looseObject({
    '@type': z.enum(['Link', 'Other', 'Identity']).optional(),
    label: text(limits.linkLabelCharacters, true),
    uri: url,
  });
  const schema = z.looseObject({
    hashAlgorithm: z.literal('blake2b-256').optional(),
    '@context': z
      .union([
        z.string(),
        z.record(z.string(), z.unknown()),
        z.array(z.unknown()),
        z.null(),
      ])
      .optional(),
    body: z.looseObject({
      givenName: text(limits.nameCharacters, true),
      bio: text(limits.bioCharacters).optional(),
      objectives: text(limits.statementCharacters).optional(),
      motivations: text(limits.statementCharacters).optional(),
      qualifications: text(limits.statementCharacters).optional(),
      email: text(limits.emailCharacters)
        .refine(
          (value) =>
            !metadataText(value) ||
            z.email().safeParse(metadataText(value)).success,
          'Use a valid email address',
        )
        .optional(),
      paymentAddress: text()
        .refine(
          (value) => isProfilePaymentAddress(metadataText(value)!, network),
          'Use a receiving payment address for this network',
        )
        .optional(),
      image: z
        .looseObject({ contentUrl: url, sha256: text().optional() })
        .optional(),
      references: z
        .array(reference)
        .superRefine((refs, ctx) => {
          const identity = refs.filter(
            (ref) => ref['@type'] === 'Identity',
          ).length;
          if (
            identity > limits.linksPerKind ||
            refs.length - identity > limits.linksPerKind
          )
            ctx.addIssue({
              code: 'custom',
              message: `Use at most ${limits.linksPerKind} links of each kind`,
            });
        })
        .optional(),
    }),
  });
  try {
    if (
      new TextEncoder().encode(JSON.stringify(document)).byteLength >
      limits.metadataBytes
    )
      return [
        {
          field: '$',
          message: `Metadata must be at most ${limits.metadataBytes} UTF-8 bytes`,
        },
      ];
    const result = schema.safeParse(document);
    if (!result.success)
      for (const issue of result.error.issues)
        issues.push({
          field: issue.path.join('.') || '$',
          message: issue.message,
        });
    const stack: { value: unknown; field: string }[] = [
      { value: document, field: '' },
    ];
    while (stack.length) {
      const { value, field } = stack.pop()!;
      if (!value || typeof value !== 'object') continue;
      for (const [key, child] of Object.entries(value)) {
        const path = field ? `${field}.${key}` : key;
        // Context definitions name signature terms but contain no signing material.
        if (key === '@context') continue;
        if (['authors', 'witness', 'signature', 'signatures'].includes(key)) {
          if (path === 'authors' && Array.isArray(child) && child.length === 0)
            continue;
          issues.push({
            field: path,
            message:
              'Signing material cannot be kept in a local profile draft. Remove this field explicitly before saving.',
          });
        } else stack.push({ value: child, field: path });
      }
    }
  } catch {
    issues.push({
      field: '$',
      message: 'Document is too deeply nested or cannot be serialized as JSON',
    });
  }
  return issues;
}

export function parseProfileMetadata(
  text: string,
  limits: ProfileLimits,
  network: number,
): ProfileMetadataResult {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON';
    const position = /position (\d+)/.exec(message);
    const explicitLine = /line (\d+)/.exec(message);
    const offset = position ? Number(position[1]) : text.length;
    let line = text.slice(0, offset).split('\n').length;
    if (explicitLine) line = Number(explicitLine[1]);
    return {
      document: null,
      issues: [
        {
          field: '$',
          line,
          message: `Invalid JSON at line ${line}: ${message}`,
        },
      ],
    };
  }
  const issues = profileMetadataIssues(document, limits, network);
  return issues.length
    ? { document: null, issues }
    : { document: document as ProfileMetadataDocument, issues: [] };
}
