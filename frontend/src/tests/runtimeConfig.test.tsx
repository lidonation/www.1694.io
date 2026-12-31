import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  RuntimeConfigProvider,
  useRuntimeSetting,
} from '@/components/runtime-config/RuntimeConfigProvider';
import {
  parsePublicRuntimeConfig,
  resolveRuntimeSettings,
  unavailableRuntimeConfig,
  type PublicRuntimeConfig,
  type RuntimeSettings,
} from '@/lib/runtimeConfig';
import {
  getRuntimeConfig,
  getRuntimeSettings,
  isRuntimeSettingEnabled,
  resetRuntimeConfigCache,
} from '@/lib/runtimeConfig.server';

const published = (
  revision: number,
  overrides: PublicRuntimeConfig['overrides'],
): PublicRuntimeConfig => ({
  schema: 1,
  revision,
  status: 'fresh',
  overrides,
});

describe('parsePublicRuntimeConfig', () => {
  test('accepts the backend projection', () => {
    const config = published(3, { 'treasury-drep-turnout': true });
    expect(parsePublicRuntimeConfig(config)).toEqual(config);
  });

  test.each([
    ['an extra field', { ...published(1, {}), reason: 'x' }],
    ['a private setting', published(1, { ['claim-mail' as 'sitemap']: true })],
    ['a string value', published(1, { sitemap: 'true' as unknown as boolean })],
    ['array overrides', { ...published(1, {}), overrides: [] }],
    ['an unknown status', { ...published(1, {}), status: 'ok' }],
    ['another schema', { ...published(1, {}), schema: 2 }],
    ['a zero revision', published(0, {})],
  ])('rejects %s', (_label, input) => {
    expect(parsePublicRuntimeConfig(input)).toBeNull();
  });
});

describe('resolveRuntimeSettings', () => {
  const frontendEnv = {
    ENTITY_CLAIMS_ENABLED: 'true',
    SITEMAP_ENABLED: 'true',
    TREASURY_DREP_TURNOUT_ENABLED: 'TRUE',
  };

  test('uses this server env for settings the revision does not override', () => {
    // Agent tools, claim entry and sitemap exist only in the frontend environment.
    expect(
      resolveRuntimeSettings(unavailableRuntimeConfig, frontendEnv, 'mainnet'),
    ).toEqual({
      revision: null,
      status: 'degraded',
      values: {
        'agent-tools': false,
        'entity-claim-entry': true,
        'mcp-server': false,
        'public-api': false,
        sitemap: true,
        'treasury-drep-turnout': false,
      },
    });
  });

  test('applies explicit overrides, including false, and network scope', () => {
    const config = published(5, {
      'entity-claim-entry': false,
      'treasury-drep-turnout': true,
    });
    expect(
      resolveRuntimeSettings(config, frontendEnv, 'preview').values,
    ).toEqual({
      'agent-tools': false,
      'entity-claim-entry': false,
      'mcp-server': false,
      'public-api': false,
      sitemap: false,
      'treasury-drep-turnout': true,
    });
  });
});

describe('server reader', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const respond = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status }),
    );

  beforeEach(() => {
    resetRuntimeConfigCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example.test/');
    vi.stubEnv('TREASURY_DREP_TURNOUT_ENABLED', 'true');
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test('fetches once per 15 seconds and shares concurrent reads', async () => {
    respond(published(1, { 'treasury-drep-turnout': false }));
    const [a, b] = await Promise.all([getRuntimeConfig(), getRuntimeConfig()]);
    expect(a.revision).toBe(1);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.example.test/runtime-config',
    );

    vi.advanceTimersByTime(14_000);
    expect(await isRuntimeSettingEnabled('treasury-drep-turnout')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // A rollback published upstream is visible after the TTL.
    vi.advanceTimersByTime(2_000);
    respond(published(2, {}));
    expect(await isRuntimeSettingEnabled('treasury-drep-turnout')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('keeps the last good projection, marked stale, when the backend fails', async () => {
    respond(published(4, { 'treasury-drep-turnout': false }));
    await getRuntimeConfig();
    vi.advanceTimersByTime(16_000);
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect(await getRuntimeSettings()).toMatchObject({
      revision: 4,
      status: 'stale',
      values: { 'treasury-drep-turnout': false },
    });
  });

  test('falls back to deployment values when nothing valid was ever read', async () => {
    respond({ ...published(1, {}), overrides: { 'claim-mail': true } });
    expect(await getRuntimeSettings()).toMatchObject({
      status: 'degraded',
      revision: null,
      values: { 'treasury-drep-turnout': true },
    });
  });

  test('an unreachable backend is retried once per TTL, not on every render', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    expect(await getRuntimeConfig()).toEqual(unavailableRuntimeConfig);
    vi.advanceTimersByTime(5_000);
    expect(await getRuntimeConfig()).toEqual(unavailableRuntimeConfig);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(11_000);
    respond(published(2, { 'treasury-drep-turnout': false }));
    expect(await getRuntimeConfig()).toMatchObject({
      revision: 2,
      status: 'fresh',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

function TurnoutProbe() {
  return (
    <p>
      {useRuntimeSetting('treasury-drep-turnout')
        ? 'turnout on'
        : 'turnout off'}
    </p>
  );
}

describe('RuntimeConfigProvider', () => {
  test('server render and hydration agree on the same revision', async () => {
    const settings: RuntimeSettings = {
      revision: 7,
      status: 'fresh',
      values: {
        'agent-tools': false,
        'entity-claim-entry': false,
        'mcp-server': false,
        'public-api': false,
        sitemap: false,
        'treasury-drep-turnout': true,
      },
    };
    const tree = (
      <RuntimeConfigProvider config={settings}>
        <TurnoutProbe />
      </RuntimeConfigProvider>
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree);
    expect(container.textContent).toBe('turnout on');
    const recoverable = vi.fn();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError: recoverable });
    });
    expect(recoverable).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.textContent).toBe('turnout on');
    act(() => root?.unmount());
    consoleError.mockRestore();
  });

  test('refuses to guess a value without a server snapshot', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    expect(() => renderToString(<TurnoutProbe />)).toThrow(
      /RuntimeConfigProvider/,
    );
    consoleError.mockRestore();
  });
});
