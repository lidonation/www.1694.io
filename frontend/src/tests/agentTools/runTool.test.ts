// @vitest-environment node
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { createPublicFetcher } from '../../../../packages/agent-tools/src/public-fetcher';
import {
  adaAmountSchema,
  drepName,
  drepNameShape,
  drepNameSource,
  lovelaceAsAda,
  pageUrlSchema,
} from '../../../../packages/agent-tools/src/fields';
import {
  defineTool,
  MAX_RESULT_CHARACTERS,
  runTool,
} from '../../../../packages/agent-tools/src/tool';

const getSample = defineTool({
  name: 'get_sample',
  description: 'Reads one sample DRep.',
  input: z.object({ id: z.string().min(1).describe('The DRep ID.') }),
  output: z.object({
    url: pageUrlSchema,
    ...drepNameShape,
    votingPowerAda: adaAmountSchema,
    about: z.string(),
  }),
  annotations: { readOnly: true, untrustedContent: true },
  read: ({ id }, fetcher) =>
    fetcher.get(
      ['dreps', id],
      z.object({
        ...drepNameSource,
        power: lovelaceAsAda,
        about: z.string().default(''),
      }),
    ),
  project: (raw, { input, pageUrl }) => ({
    url: pageUrl('dreps', input.id),
    ...drepName(raw),
    votingPowerAda: raw.power,
    about: raw.about,
  }),
});

const siteUrl = 'https://www.1694.io/en';
const run = (
  body: unknown,
  init?: ResponseInit,
  input: unknown = { id: 'a' },
) =>
  runTool(getSample, input, {
    siteUrl,
    fetcher: createPublicFetcher({
      apiUrl: 'https://api.example',
      fetch: async () => Response.json(body, init),
    }),
  });

test('returns the chosen fields and nothing else the API sends', async () => {
  expect(
    await run({
      given_name: 'Ada',
      power: '1500000',
      payment_address: 'addr1',
      metadata: { image: 'x' },
    }),
  ).toEqual({
    status: 'ok',
    result: {
      url: 'https://www.1694.io/en/dreps/a',
      name: 'Ada',
      verified: true,
      votingPowerAda: '1.5',
      about: '',
    },
  });
});

test('drops a field the projection adds without declaring it', async () => {
  const leaky = defineTool({
    name: 'leaky',
    description: 'Copies the whole response.',
    input: z.object({}),
    output: z.object({ url: pageUrlSchema }),
    annotations: { readOnly: true, untrustedContent: false },
    read: (_input, fetcher) => fetcher.get(['x'], z.looseObject({})),
    project: (raw, { pageUrl }) => ({ ...raw, url: pageUrl('x') }),
  });
  const outcome = await runTool(
    leaky,
    {},
    {
      siteUrl,
      fetcher: { get: async () => ({ payment_address: 'addr1' }) as never },
    },
  );
  expect(outcome).toEqual({
    status: 'ok',
    result: { url: 'https://www.1694.io/en/x' },
  });
});

test('flags an unverified name', async () => {
  expect(await run({ unverified_name: 'Everstake', power: 0 })).toMatchObject({
    result: { name: 'Everstake', verified: false },
  });
});

test('refuses input outside the schema without reading', async () => {
  const get = vi.fn();
  expect(
    await runTool(getSample, { id: '' }, { siteUrl, fetcher: { get } }),
  ).toMatchObject({
    status: 'error',
    error: { code: 'invalid_input', message: expect.stringContaining('id') },
  });
  expect(get).not.toHaveBeenCalled();
});

test('refuses an input field the tool does not have instead of ignoring it', async () => {
  const get = vi.fn();
  expect(
    await runTool(
      getSample,
      { id: 'a', statsu: 'active' },
      { siteUrl, fetcher: { get } },
    ),
  ).toMatchObject({
    status: 'error',
    error: {
      code: 'invalid_input',
      message: expect.stringContaining('statsu'),
    },
  });
  expect(get).not.toHaveBeenCalled();
});

test('keeps the account of a badly wrong input short enough for a result', async () => {
  const unknown = Array.from({ length: 500 }, (_, index) => [`f${index}`, 1]);
  const outcome = await run(
    {},
    {},
    { id: 'a', ...Object.fromEntries(unknown) },
  );
  if (outcome.status !== 'error') throw new Error('Expected an error');
  expect(outcome.error.message).toContain('f0');
  expect(JSON.stringify(outcome.error.message).length).toBeLessThan(
    MAX_RESULT_CHARACTERS,
  );
});

test('blames the answer, not the input, for a page address it cannot fill', async () => {
  const listRows = defineTool({
    name: 'list_rows',
    description: 'Links the first row.',
    input: z.object({}),
    output: z.object({ url: pageUrlSchema }),
    annotations: { readOnly: true, untrustedContent: false },
    read: (_input, fetcher) => fetcher.get(['x'], z.object({ id: z.string() })),
    project: ({ id }, { pageUrl }) => ({ url: pageUrl('dreps', id) }),
  });
  const fetcher = { get: async () => ({ id: '' }) as never };
  expect(await runTool(listRows, {}, { siteUrl, fetcher })).toMatchObject({
    status: 'error',
    error: { code: 'malformed_response' },
  });
});

test('404 is "not found", not an error', async () => {
  expect(await run({}, { status: 404 })).toEqual({ status: 'not_found' });
});

test('a failed read is an error with the retry time', async () => {
  expect(
    await run({}, { status: 503, headers: { 'retry-after': '30' } }),
  ).toEqual({
    status: 'error',
    error: {
      code: 'unavailable',
      message: expect.stringContaining('Try again in 30 seconds.'),
      retryAfterSeconds: 30,
    },
  });
});

test('allows a result of 1,500 characters and refuses a longer one', async () => {
  const size = async (about: string) => {
    const outcome = await run({ power: 0, about });
    return outcome.status === 'ok'
      ? JSON.stringify(outcome.result).length
      : outcome;
  };
  const room = 1500 - ((await size('')) as number);
  expect(await size('x'.repeat(room))).toBe(1500);
  expect(await size('x'.repeat(room + 1))).toMatchObject({
    error: { code: 'result_too_large' },
  });
});

test('a cancelled call rejects instead of returning a result', async () => {
  await expect(
    runTool(
      getSample,
      { id: 'a' },
      {
        siteUrl,
        fetcher: createPublicFetcher({
          apiUrl: 'https://api.example',
          signal: AbortSignal.abort(new Error('stopped')),
        }),
      },
    ),
  ).rejects.toThrow('stopped');
});
