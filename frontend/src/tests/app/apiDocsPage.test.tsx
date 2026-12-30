import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, waitFor, within } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Page from '@/app/[locale]/learn/api/page';
import { firstAnswer } from '@/components/apiDocs/examples';
import { IntlProvider } from '@/components/providers/IntlProvider';
import type { Locale } from '@/constants/locales';
import { resetRuntimeConfigCache } from '@/lib/runtimeConfig.server';
import { PUBLIC_API_LIMITS } from '../../../../packages/public-api/src/limits';
import de from '../../../messages/de.json';
import en from '../../../messages/en.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi_ from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import { expectNoAxeViolations } from '../components/ui/helpers';

const api = 'https://preview-api.1694.io';
const catalogs = { en, de, ja, sw, vi: vi_, zh };
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: Locale }) =>
    createTranslator({
      locale,
      messages: catalogs[locale],
      namespace: 'apiDocsPage',
    }),
}));
const mountScalar = vi.hoisted(() => vi.fn(() => vi.fn()));
vi.mock('@/components/apiDocs/mountScalar', () => ({ mountScalar }));

const spec = JSON.parse(
  readFileSync(
    join(__dirname, '../../../../backend/src/public-api/openapi.json'),
    'utf8',
  ),
);
let specAnswer: () => Response;
const request = vi.fn(async (url: string, _init?: RequestInit) =>
  url.endsWith('/runtime-config')
    ? Response.json({
        schema: 1,
        revision: null,
        status: 'env',
        overrides: { 'public-api': enabled },
      })
    : specAnswer(),
);
let enabled: boolean;

beforeEach(() => {
  resetRuntimeConfigCache();
  enabled = true;
  specAnswer = () => Response.json(spec);
  mountScalar.mockClear();
  request.mockClear();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', `${api}/`);
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const view = async (locale: Locale = 'en') =>
  render(
    <IntlProvider locale={locale} messages={catalogs[locale]}>
      <main>{await Page({ params: Promise.resolve({ locale }) })}</main>
    </IntlProvider>,
  );

test('states the limits the API applies and the address of its own deployment', async () => {
  await view();
  const [burst, day] = PUBLIC_API_LIMITS;
  expect(
    screen.getByText(
      new RegExp(
        `^Each IP address can send ${burst.requests} requests in ${burst.seconds} seconds, and ${day.requests.toLocaleString('en-US')} in 24 hours`,
      ),
    ),
  ).toBeInTheDocument();
  expect(screen.getByText(`${api}/v1`)).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'cURL' })).toHaveTextContent(
    `curl "${api}/v1/governance-actions`,
  );
});

test('states the terms', async () => {
  await view();
  const terms = within(
    screen
      .getByRole('heading', { name: 'Using the data' })
      .closest('section') as HTMLElement,
  );
  expect(terms.getByText(/beta/)).toBeInTheDocument();
  expect(terms.getByRole('link')).toHaveAttribute('href', '/en');
  expect(terms.getByText(/90 days/)).toBeInTheDocument();
  expect(terms.getByText('/v1')).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Changelog' }),
  ).toBeInTheDocument();
});

test('reads the endpoints from the API, without cookies', async () => {
  await view();
  await waitFor(() => expect(mountScalar).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledWith(
    `${api}/v1/openapi.json`,
    expect.objectContaining({ credentials: 'omit' }),
  );
  const [, { spec: shown }] = mountScalar.mock.lastCall as unknown as [
    HTMLElement,
    { spec: typeof spec },
  ];
  expect(shown.servers).toEqual([{ url: api }]);
  expect(Object.keys(shown.paths)).toEqual(Object.keys(spec.paths));
});

test('says so when the endpoints do not load, and tries again', async () => {
  specAnswer = () => new Response('', { status: 503 });
  await view();
  expect(
    await screen.findByText(en.apiDocsPage.reference.failed.title),
  ).toBeInTheDocument();
  expect(mountScalar).not.toHaveBeenCalled();
  specAnswer = () => Response.json(spec);
  screen.getByRole('button', { name: 'Try again' }).click();
  await waitFor(() => expect(mountScalar).toHaveBeenCalledOnce());
});

test('says that the API is off, and does not call it', async () => {
  enabled = false;
  await view();
  expect(screen.getByText(en.apiDocsPage.off.title)).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { level: 1, name: '1694.io API' }),
  ).toBeInTheDocument();
  expect(request.mock.calls.map(([url]) => url)).not.toContain(
    `${api}/v1/openapi.json`,
  );
});

test('the example answer has the fields of the real one', () => {
  const real =
    spec.paths['/v1/governance-actions'].get.responses[200].content[
      'application/json'
    ].example;
  expect(real.data[0]).toMatchObject({
    ...firstAnswer.data[0],
    // Ours shows an open vote.
    status: expect.any(String),
  });
  expect(Object.keys(firstAnswer.page)).toEqual(Object.keys(real.page));
  expect(Object.keys(firstAnswer.freshness)).toEqual(
    Object.keys(real.freshness),
  );
  const statuses = spec.paths['/v1/governance-actions'].get.parameters.find(
    ({ name }: { name: string }) => name === 'status',
  ).schema.enum;
  expect(statuses).toContain(firstAnswer.data[0].status);
});

test.each(Object.keys(catalogs) as Locale[])(
  'the %s introduction is translated and has no automated accessibility violations',
  async (locale) => {
    const { container } = await view(locale);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: catalogs[locale].apiDocsPage.title,
      }),
    ).toBeInTheDocument();
    const article = container.querySelector('article') as HTMLElement;
    for (const example of article.querySelectorAll('pre')) example.remove();
    expect(article).not.toHaveTextContent(/<\/?\w+>|\{\w+/);
    expect(article).not.toHaveTextContent(
      catalogs[locale].common.messageUnavailable,
    );
    await expectNoAxeViolations(container);
  },
);
