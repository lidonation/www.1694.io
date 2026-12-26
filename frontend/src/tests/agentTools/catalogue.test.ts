import { expect, test } from 'vitest';
import { z } from 'zod';
import {
  browserCatalogue,
  catalogue,
  inputJsonSchema,
  outputJsonSchema,
} from '../../../../packages/agent-tools/src/catalogue';
import { catalogueProblems } from '../../../../packages/agent-tools/src/catalogue-rules';
import {
  adaAmountSchema,
  lovelaceAsAda,
  pageUrlSchema,
} from '../../../../packages/agent-tools/src/fields';
import { defineTool } from '../../../../packages/agent-tools/src/tool';

const tool = (
  part: { name?: string; description?: string } = {},
  output: z.ZodRawShape = {},
  input: z.ZodRawShape = {},
) =>
  defineTool({
    name: 'list_samples',
    description: 'Lists samples.',
    annotations: { readOnly: true, untrustedContent: false },
    ...part,
    input: z.object(input),
    output: z.object({ url: pageUrlSchema, ...output }),
    read: async () => ({}),
    project: () => ({ url: '' }),
  });

test('every tool in the catalogue follows the rules', () => {
  expect(catalogueProblems(browserCatalogue)).toEqual([]);
});

test('open_page is for browsers only, and the only tool that does more than read', () => {
  const names = (tools: typeof catalogue) => tools.map(({ name }) => name);
  expect(names(browserCatalogue)).toEqual([...names(catalogue), 'open_page']);
  expect(
    browserCatalogue.filter(({ annotations }) => !annotations.readOnly),
  ).toMatchObject([{ name: 'open_page' }]);
});

test('accepts nested rows, optional fields and ada amounts', () => {
  const rows = z.array(
    z.object({
      status: z.enum(['open', 'closed']),
      votingPowerAda: adaAmountSchema.nullable(),
      epoch: z.int().optional(),
      historyAda: z.array(adaAmountSchema),
    }),
  );
  const good = tool({}, { rows }, { page: z.coerce.number().default(1) });
  expect(catalogueProblems([good])).toEqual([]);
  expect(inputJsonSchema(good)).toMatchObject({
    type: 'object',
    properties: { page: { default: 1 } },
    additionalProperties: false,
  });
  expect(outputJsonSchema(good)).toMatchObject({
    type: 'object',
    required: ['url', 'rows'],
    additionalProperties: false,
  });
});

test.each([
  ['a repeated name', [tool(), tool()], /already used/],
  ['a long name', [tool({ name: 'a'.repeat(31) })], /30 characters/],
  ['a name with spaces', [tool({ name: 'List samples' })], /snake_case/],
  ['no description', [tool({ description: ' ' })], /500 characters/],
  [
    'a long description',
    [tool({ description: 'a'.repeat(501) })],
    /500 characters/,
  ],
  ['input without JSON Schema', [tool({}, {}, { at: z.date() })], /input/],
  ['output without JSON Schema', [tool({}, { at: z.date() })], /output/],
  ['an open object', [tool({}, { raw: z.looseObject({}) })], /raw.*any field/],
  [
    'a record inside a list',
    [tool({}, { rows: z.array(z.record(z.string(), z.string())) })],
    /rows.*any field/,
  ],
  ['an unknown value', [tool({}, { raw: z.unknown() })], /raw.*any value/],
  ['an amount in lovelace', [tool({}, { lovelace: z.string() })], /lovelace/],
  [
    'an ada amount as a number',
    [tool({}, { powerAda: z.number() })],
    /powerAda.*decimal string/,
  ],
  [
    'an ada amount without its unit',
    [tool({}, { power: adaAmountSchema })],
    /power.*end in "Ada"/,
  ],
  [
    'a list of ada amounts without their unit',
    [tool({}, { powers: z.array(adaAmountSchema) })],
    /powers.*end in "Ada"/,
  ],
  ['a url that is any text', [tool({}, { url: z.string() })], /page address/],
  [
    'a conversion in the output',
    [tool({}, { powerAda: lovelaceAsAda })],
    /output/,
  ],
])('reports %s', (_name, tools, problem) => {
  expect(catalogueProblems(tools).join('\n')).toMatch(problem);
});

test('reports a result without a page address', () => {
  const lost = defineTool({
    name: 'lost',
    description: 'Has no page address.',
    annotations: { readOnly: true, untrustedContent: false },
    input: z.object({}),
    output: z.object({ total: z.int() }),
    read: async () => ({}),
    project: () => ({ total: 0 }),
  });
  expect(catalogueProblems([lost])).toEqual([expect.stringMatching(/url/)]);
});
