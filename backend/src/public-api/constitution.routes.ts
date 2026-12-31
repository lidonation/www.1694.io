import { z } from 'zod';
import {
  defineRoute,
  epochPoint,
  exampleFreshness,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
} from './contract';

const TAG = 'Constitution';

const summary = {
  id: z
    .string()
    .describe(
      'CIP-129 ID of the governance action that proposed this version, or `interim` for the one Cardano started with.',
    ),
  name: z.string().describe('The name 1694.io uses for it.'),
  status: z
    .enum(['in-force', 'replaced', 'not-ratified', 'proposed', 'unknown'])
    .describe(
      '`unknown`: it was enacted, but the ledger names a constitution that is not in this list yet.',
    ),
  submitted: epochPoint.nullable().describe('Null for `interim`.'),
  inForceFrom: epochPoint
    .nullable()
    .describe('First epoch in force, and when it starts. Null if never.'),
  inForceUntil: epochPoint
    .nullable()
    .describe(
      'Last epoch in force, and when it ends. Null while in force, or if never.',
    ),
  documentUrl: z.string().nullable(),
  documentHash: z.string().nullable().describe('The hash on chain.'),
  guardrailsScriptHash: z
    .string()
    .nullable()
    .describe('Hash of the script that checks some actions. Null without one.'),
};

const listItem = z.object(summary).meta({ id: 'ConstitutionSummary' });

const record = z
  .object({
    ...summary,
    textState: z
      .enum(['verified', 'mismatch', 'unavailable'])
      .describe(
        '`verified`: the text matches the hash on chain. `mismatch`: it does not, so do not rely on it. `unavailable`: 1694.io has no copy, so `sections` is empty.',
      ),
    title: z.string().nullable(),
    sections: z
      .array(
        z.object({
          id: z.string().describe('Unique in this version.'),
          part: z
            .string()
            .describe('Such as `Preamble`, `Article I` or `Appendix II`.'),
          partTitle: z.string().nullable(),
          title: z
            .string()
            .nullable()
            .describe('Null for text before the first section of a part.'),
          text: z
            .string()
            .describe(
              'Plain text. Paragraphs, list items and table rows are on lines of their own, and the cells of a row are divided by ` | `.',
            ),
        }),
      )
      .describe(
        'The text in the order of the document, in its original language. For the exact document, use `documentUrl`.',
      ),
  })
  .meta({ id: 'Constitution' });

const example = {
  id: 'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
  name: 'Cardano Constitution 1 (v1.0)',
  status: 'in-force' as const,
  submitted: { epoch: 537, date: '2025-01-30T17:17:38.000Z' },
  inForceFrom: { epoch: 542, date: '2025-02-23T21:44:51.000Z' },
  inForceUntil: null,
  documentUrl: 'ipfs://example',
  documentHash: 'a'.repeat(64),
  guardrailsScriptHash: 'c'.repeat(56),
};
const exampleRecord = {
  data: {
    ...example,
    textState: 'verified' as const,
    title: 'Cardano Blockchain Ecosystem Constitution',
    sections: [
      {
        id: 'article-i-section-1',
        part: 'Article I',
        partTitle: 'Cardano Blockchain Tenets and Guardrails',
        title: 'Section 1',
        text: 'These Tenets shall guide all participants.',
      },
    ],
  },
  freshness: exampleFreshness,
};

export const getConstitution = defineRoute({
  path: '/v1/constitution',
  operationId: 'getConstitution',
  tag: TAG,
  summary: 'Get the constitution in force',
  description:
    'The constitution that the Cardano ledger names as current, with its text.',
  params: noInput,
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 300,
  example: { params: {}, query: {}, answer: exampleRecord },
});

export const listConstitutionVersions = defineRoute({
  path: '/v1/constitution/versions',
  operationId: 'listConstitutionVersions',
  tag: TAG,
  summary: 'List the versions of the constitution',
  description:
    'Every constitution that was in force or proposed, newest first, without the texts.',
  params: noInput,
  query: z.object(pageQuery),
  output: pageAnswer(listItem),
  cacheSeconds: 300,
  example: {
    params: {},
    query: {},
    answer: {
      data: [example],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});

export const getConstitutionVersion = defineRoute({
  path: '/v1/constitution/versions/{id}',
  operationId: 'getConstitutionVersion',
  tag: TAG,
  summary: 'Get one version of the constitution',
  description: 'One version, with its text.',
  params: z.object({
    id: z
      .string()
      .regex(/^(interim|gov_action1[a-z0-9]{59,61})$/)
      .describe('An `id` from the list of versions.'),
  }),
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 300,
  example: { params: { id: example.id }, query: {}, answer: exampleRecord },
});
