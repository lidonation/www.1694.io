import { z } from 'zod';
import {
  isSearchText,
  MAX_SEARCH_LENGTH,
} from '../governance/gateway-governance-search';

/**
 * One `/v1` route. The same definition serves the route (`PublicRoute`) and
 * describes it in `openapi.json`, so the two cannot differ.
 */
export interface RouteDefinition<
  Params extends z.ZodObject = z.ZodObject,
  Query extends z.ZodObject = z.ZodObject,
  Output extends z.ZodObject = z.ZodObject,
> {
  /** As OpenAPI writes it, such as `/v1/things/{id}`. */
  path: `/v1${string}`;
  /** Never changes: generated clients use it as the function name. */
  operationId: string;
  tag: string;
  summary: string;
  description: string;
  params: Params;
  query: Query;
  /** The allowlist. What it does not name never leaves the server. */
  output: Output;
  /** How long anyone may keep the answer. */
  cacheSeconds: number;
  /** A longer time for an answer that will not change any more. */
  final?: {
    cacheSeconds: number;
    /** Completes "or for … seconds once" in the reference. */
    description: string;
    when(answer: z.output<Output>): boolean;
  };
  /** Set when another record can have replaced this one: says where the answer leads. */
  redirect?: string;
  /** Email and payment addresses in the texts of the answer are replaced with a note. */
  hidesContacts?: true;
  example: {
    params: z.input<Params>;
    query: z.input<Query>;
    answer: z.input<Output>;
  };
}

/** Keeps the exact types of the schemas for `RouteInput` and `RouteAnswer`. */
export const defineRoute = <
  Params extends z.ZodObject,
  Query extends z.ZodObject,
  Output extends z.ZodObject,
>(
  definition: RouteDefinition<Params, Query, Output>,
) => definition;

export type RouteInput<R extends RouteDefinition> = z.output<R['params']> &
  z.output<R['query']>;
/** What a handler returns, before the output schema picks from it. */
export type RouteAnswer<R extends RouteDefinition> = z.input<R['output']>;

export const noInput = z.object({});

// The rules every `/v1` route shares. Changing one is a breaking change.

/** Raising it later breaks nobody. Lowering it would. */
const MAX_PAGE_SIZE = 50;

export const pageQuery = {
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(1)
    .describe('Page number. The first page is 1.'),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(20)
    .describe('Records on one page.'),
};

/** What people type. PostgreSQL refuses a null character, which would be our 500. */
export const typedText = z
  .string()
  .max(200)
  .refine((text) => !text.includes('\0'), 'Must not hold a null character');

/** What the gateway's search takes. Empty is no search. */
export const searchQuery = z
  .string()
  .trim()
  .max(MAX_SEARCH_LENGTH, { abort: true })
  .refine((q) => !q || isSearchText(q), {
    message: 'Use at least two letters or numbers',
  })
  .default('');

export const count = z.int().min(0);
export const epoch = count.describe('Cardano epoch number.');
export const lovelace = z
  .string()
  .regex(/^\d+$/)
  .describe(
    'Lovelace, as a string so no digit is lost. 1 ada is 1,000,000 lovelace.',
  );
export const utcDate = z.iso
  .datetime()
  .describe('Date and time in UTC, ISO 8601.');

export const epochPoint = z
  .object({ epoch: epoch.nullable(), date: utcDate.nullable() })
  .meta({ id: 'EpochPoint', description: 'An epoch and its date in UTC.' });

/** An entity of the registry, with its page. */
export const entityLink = z
  .object({ slug: z.string(), name: z.string(), url: z.string() })
  .meta({ id: 'EntityLink' });

export const day = z.iso.date().describe('Date, ISO 8601.');

export const money = z
  .object({
    amount: z
      .string()
      .regex(/^\d+(\.\d+)?$/)
      .describe('Exact decimal number in `unit`, as a string.'),
    unit: z
      .string()
      .describe(
        '`ADA`, `USD`, `USDM` or the name of another currency or token.',
      ),
  })
  .meta({
    id: 'Money',
    description:
      'An amount in its own unit. Nothing is converted, so never add amounts in different units.',
  });

export const source = z
  .object({
    name: z.string(),
    url: z.string(),
    readAt: day.describe('Day 1694.io read it.'),
  })
  .meta({ id: 'Source', description: 'Where a figure comes from, and when.' });

export const figure = money.extend({ source }).meta({
  id: 'Figure',
  description:
    'An amount in its own unit, with its source. Nothing is converted, so never add amounts in different units.',
});
export type Figure = z.input<typeof figure>;

export const percent = z.number().min(0).max(100).describe('From 0 to 100.');

export const rationale = z
  .object({ url: z.string(), hash: z.string().nullable() })
  .nullable()
  .describe(
    'Where the voter says it explains the vote, and the hash on chain. 1694.io has not checked the document. Null when there is none.',
  );

const freshness = z
  .object({
    updatedAt: utcDate
      .nullable()
      .describe(
        'Time of the newest block the data includes. For data that is not from the chain: when its source was last read.',
      ),
    epoch: epoch
      .nullable()
      .describe(
        'Epoch of that block. Null for data that is not from the chain.',
      ),
    stale: z
      .boolean()
      .nullable()
      .describe(
        'True when the data is more than two epochs behind the chain. Null when that cannot be told.',
      ),
  })
  .meta({ id: 'Freshness', description: 'How fresh the data is.' });

export const exampleFreshness = {
  updatedAt: '2025-06-24T09:30:00.000Z',
  epoch: 567,
  stale: false,
};

/** Data that people or other sites publish has no block. */
export const sourceFreshness = (readAt: string | null) => ({
  updatedAt: readAt && new Date(readAt).toISOString(),
  epoch: null,
  stale: null,
});

/** The answer of a route about one record. */
export const recordAnswer = <T extends z.ZodType>(record: T) =>
  z.object({ data: record, freshness });

/** The answer of a route that lists records. */
export const pageAnswer = <T extends z.ZodType>(record: T) =>
  z.object({
    data: z.array(record).describe('Empty when nothing matches.'),
    page: z
      .object({
        number: count,
        size: count,
        totalItems: count,
        totalPages: count,
      })
      .meta({ id: 'Page' }),
    freshness,
  });

/** One page of a list that is read whole. */
export const pageOf = <T>(
  rows: readonly T[],
  { page, pageSize }: { page: number; pageSize: number },
) => ({
  rows: rows.slice((page - 1) * pageSize, page * pageSize),
  page: pageInfo(rows.length, { page, pageSize }),
});

export const pageInfo = (
  totalItems: number,
  { page, pageSize }: { page: number; pageSize: number },
) => ({
  number: page,
  size: pageSize,
  totalItems,
  totalPages: Math.ceil(totalItems / pageSize),
});

export const errorAnswer = z
  .object({
    statusCode: z.int(),
    message: z.string(),
    issues: z
      .array(
        z.object({
          location: z.enum(['param', 'query']),
          path: z.string().describe('Name of the input.'),
          message: z.string(),
        }),
      )
      .optional()
      .describe('On a 400: each input that was not accepted.'),
  })
  .meta({ id: 'Error', description: 'Every error has this shape.' });
export type ErrorAnswer = z.input<typeof errorAnswer>;
