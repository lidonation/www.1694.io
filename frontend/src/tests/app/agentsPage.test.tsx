import { fireEvent, render, screen, within } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Page from '@/app/[locale]/learn/ai-agents/page';
import { toolSummary } from '@/components/agents/AgentsPage';
import { IntlProvider } from '@/components/providers/IntlProvider';
import type { Locale } from '@/constants/locales';
import { resetRuntimeConfigCache } from '@/lib/runtimeConfig.server';
import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import { expectNoAxeViolations } from '../components/ui/helpers';
import de from '../../../messages/de.json';
import en from '../../../messages/en.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi_ from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const address = 'https://preview-api.1694.io/mcp';
const catalogs = { en, de, ja, sw, vi: vi_, zh };
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: Locale }) =>
    createTranslator({
      locale,
      messages: catalogs[locale],
      namespace: 'agentsPage',
    }),
}));
const writeText = vi.fn<(text: string) => Promise<void>>();

function setServer(enabled: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        schema: 1,
        revision: null,
        status: 'env',
        overrides: { 'mcp-server': enabled },
      }),
    ),
  );
}

beforeEach(() => {
  resetRuntimeConfigCache();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://preview-api.1694.io/');
  setServer(true);
  writeText.mockReset().mockResolvedValue();
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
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
const box = (name: string) => screen.getByRole('region', { name });

test('lists every tool of the catalogue, with a first sentence people can read', async () => {
  const { container } = await view();
  const names = [...container.querySelectorAll('dt')].map((x) => x.textContent);
  expect(names).toEqual(catalogue.map(({ name }) => name));
  expect(
    screen.getByText(new RegExp(`^The server has ${catalogue.length} tools`)),
  ).toBeInTheDocument();
  for (const { description } of catalogue) {
    const summary = toolSummary(description);
    expect(summary).toMatch(/^[A-Z][^{}]+\.$/);
    expect(screen.getByText(summary)).toBeInTheDocument();
  }
  // It names the site, whose name has a dot of its own.
  expect(toolSummary('Lists notes on 1694.io by date. Use get_note.')).toBe(
    'Lists notes on 1694.io by date.',
  );
});

test('states the limits the server applies', async () => {
  await view();
  expect(screen.getByText(/^20 requests in 10 seconds/)).toBeInTheDocument();
  expect(screen.getByText(/^1,500 characters/)).toBeInTheDocument();
  expect(screen.getByText(/^20 seconds for each/)).toBeInTheDocument();
  expect(screen.getByText(/IP address for 10 seconds/)).toBeInTheDocument();
});

test('gives the address of its own deployment, in every set of steps that needs it', async () => {
  await view();
  expect(box('Server address')).toHaveTextContent(address);
  fireEvent.click(screen.getByRole('button', { name: 'Copy address' }));
  expect(await screen.findByText('Copied')).toBeInTheDocument();
  expect(writeText).toHaveBeenLastCalledWith(address);

  const code = async (app: string) => {
    fireEvent.click(screen.getByRole('tab', { name: app }));
    const panel = await screen.findByRole('tabpanel', { name: app });
    fireEvent.click(within(panel).getByRole('button', { name: /^Copy/ }));
    return writeText.mock.lastCall?.[0];
  };
  expect(await code('Claude Code')).toBe(
    `claude mcp add --transport http --scope user 1694-io ${address}`,
  );
  expect(await code('Codex')).toBe(`codex mcp add 1694-io --url ${address}`);
  expect(JSON.parse((await code('Other apps')) ?? '')).toEqual({
    mcpServers: { '1694-io': { url: address } },
  });
});

test('says so when copying fails', async () => {
  writeText.mockRejectedValue(new Error('denied'));
  await view();
  fireEvent.click(screen.getByRole('button', { name: 'Copy address' }));
  expect(
    await screen.findByText(en.cardanoSigner.copyFailed),
  ).toBeInTheDocument();
});

test('says that the server is off only while it is', async () => {
  const { unmount } = await view();
  expect(screen.queryByText(en.agentsPage.off.title)).not.toBeInTheDocument();
  unmount();
  resetRuntimeConfigCache();
  setServer(false);
  await view();
  expect(screen.getByText(en.agentsPage.off.title)).toBeInTheDocument();
});

test.each(Object.keys(catalogs) as Locale[])(
  'the %s page is translated and has no automated accessibility violations',
  async (locale) => {
    const { container } = await view(locale);
    const messages = catalogs[locale].agentsPage;
    expect(
      screen.getByRole('heading', { level: 1, name: messages.title }),
    ).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/<\/?\w+>|\{\w+/);
    expect(container).not.toHaveTextContent(
      catalogs[locale].common.messageUnavailable,
    );
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab);
      await expectNoAxeViolations(container);
    }
  },
);
