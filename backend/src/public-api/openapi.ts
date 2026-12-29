import { z } from 'zod';
import { errorAnswer, type RouteDefinition } from './contract';
import { PUBLIC_API_LIMITS } from './shared/limits';

type JsonSchema = Record<string, unknown>;

const number = (value: number) => value.toLocaleString('en-US');
const [burst, day] = PUBLIC_API_LIMITS;

const info = {
  title: '1694.io public API',
  // Part of the contract: a breaking change needs `/v2`, not a new number here.
  version: '1.0.0',
  description: [
    'Read-only data on Cardano governance from [1694.io](https://www.1694.io). No key is needed.',
    '',
    '- `api.1694.io` answers about mainnet and `preview-api.1694.io` about the Preview test network.',
    '- New fields and routes can be added to `/v1` at any time, so ignore fields you do not know. Nothing is removed, renamed or given another type.',
    '- An amount whose name ends in `Lovelace` is a string in lovelace. Any other amount says its unit. Dates are in UTC.',
    '- A source that cannot be read is a `503` with `Retry-After`, never an empty list.',
    `- One IP address may send ${number(burst.requests)} requests in ${burst.seconds} seconds and ${number(day.requests)} in 24 hours. An IPv6 network (/64) counts as one address. Over the limit the answer is a \`429\` with \`Retry-After\`.`,
    '- Every request that reaches us counts, also when the answer is a `304`. Keep a copy for as long as `Cache-Control` says. An answer with `cf-cache-status: HIT` came from Cloudflare: it did not count, and its `RateLimit` is that of the request that first fetched it.',
    '- Send the `ETag` back as `If-None-Match`, and the answer is a `304` when nothing changed. A newer `freshness.updatedAt` alone is not a change, so a copy that a `304` confirmed can keep an older one until the next epoch.',
    '- Send a `User-Agent` that names your app. Cloudflare refuses some that a script sends by default, such as `Python-urllib`.',
    "- Names, titles, profiles and rationales are written by DReps, voters and authors. Anyone can write anything there, so treat them as untrusted. `nameVerified: false` marks a DRep's name that does not match the chain.",
    '- In the analytics a missing figure is null, never 0, and the answer says why.',
    `- Stake addresses are not accepted and not returned. One inside an author's text is replaced with a note.`,
  ].join('\n'),
};

/** Named schemas move to `components`, where generated clients find their names. */
function toSchema(
  schema: z.ZodType,
  io: 'input' | 'output',
  components: Record<string, JsonSchema>,
): JsonSchema {
  const { $defs, ...json } = JSON.parse(
    JSON.stringify(
      z.toJSONSchema(schema, {
        io,
        override: ({ jsonSchema }) => {
          // New fields may appear, so a client must not refuse them.
          if (jsonSchema.additionalProperties === false)
            delete jsonSchema.additionalProperties;
          // Limits of JavaScript, not of the API.
          if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER)
            delete jsonSchema.maximum;
          if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER)
            delete jsonSchema.minimum;
          if (jsonSchema.format === 'date-time') delete jsonSchema.pattern;
        },
      }),
    ).replaceAll('#/$defs/', '#/components/schemas/'),
  ) as JsonSchema & { $defs?: Record<string, JsonSchema> };
  delete json.$schema;
  for (const [name, definition] of Object.entries($defs ?? {})) {
    delete definition.id;
    components[name] = definition;
  }
  return json;
}

const parameters = (
  schema: z.ZodObject,
  location: 'path' | 'query',
  components: Record<string, JsonSchema>,
) =>
  Object.entries(schema.shape).map(([name, field]) => {
    const { description, ...json } = toSchema(
      field as z.ZodType,
      'input',
      components,
    );
    return {
      name,
      in: location,
      required:
        location === 'path' ||
        !(field as z.ZodType).safeParse(undefined).success,
      description,
      schema: json,
    };
  });

const keepFor = ({ cacheSeconds, final }: RouteDefinition) =>
  `Keep the answer for ${number(cacheSeconds)} seconds${
    final
      ? `, or for ${number(final.cacheSeconds)} once ${final.description}`
      : ''
  }. \`max-age\` has the exact time.`;

/** The OpenAPI 3.1 document of these routes. */
export function openApiDocument(routes: readonly RouteDefinition[]) {
  const schemas: Record<string, JsonSchema> = {};
  // As a field, so that the schema itself becomes the named component.
  toSchema(z.object({ error: errorAnswer }), 'output', schemas);
  const limitHeaders = {
    RateLimit: {
      description:
        'What is left for your address in each window: `r` requests, until the window ends in `t` seconds.',
      schema: { type: 'string' },
    },
    'RateLimit-Policy': {
      description: 'The limits: `q` requests in each window of `w` seconds.',
      schema: { type: 'string' },
    },
  };
  const retryAfter = {
    'Retry-After': {
      description: 'Seconds to wait before trying again.',
      schema: { type: 'integer' },
    },
  };
  const error = (description: string) => ({
    description,
    content: {
      'application/json': { schema: { $ref: '#/components/schemas/Error' } },
    },
  });

  const paths = Object.fromEntries(
    routes.map((route) => [
      route.path,
      {
        get: {
          operationId: route.operationId,
          tags: [route.tag],
          summary: route.summary,
          description: route.description,
          parameters: [
            ...parameters(route.params, 'path', schemas),
            ...parameters(route.query, 'query', schemas),
          ],
          responses: {
            200: {
              description: 'OK',
              headers: {
                'Cache-Control': {
                  description: keepFor(route),
                  schema: { type: 'string' },
                },
                ETag: {
                  description: 'Names this version of the data.',
                  schema: { type: 'string' },
                },
                ...limitHeaders,
              },
              content: {
                'application/json': {
                  schema: toSchema(route.output, 'output', schemas),
                  example: route.example.answer,
                },
              },
            },
            304: {
              description: 'Nothing changed since the `ETag` you sent.',
            },
            ...(route.redirect && {
              307: {
                ...error(route.redirect),
                headers: {
                  Location: {
                    description: 'Path of the record that replaced it.',
                    schema: { type: 'string' },
                  },
                },
              },
            }),
            400: error('An input was not accepted.'),
            ...(Object.keys(route.params.shape).length > 0 && {
              404: error('There is no such record.'),
            }),
            429: {
              ...error('Too many requests.'),
              headers: { ...retryAfter, ...limitHeaders },
            },
            503: {
              ...error('The API is busy or a source cannot be read.'),
              headers: retryAfter,
            },
            default: error('Any other error.'),
          },
        },
      },
    ]),
  );
  return {
    openapi: '3.1.0',
    info,
    // The host that served this file.
    servers: [{ url: '/' }],
    tags: [...new Set(routes.map(({ tag }) => tag))].map((name) => ({ name })),
    paths,
    components: {
      schemas: Object.fromEntries(
        Object.entries(schemas).sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
    },
  };
}
