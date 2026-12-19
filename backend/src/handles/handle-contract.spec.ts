import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { handleRuntime } from './handle-contract';

const SELF_HOSTED =
  'http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141';

const runtime = (network: string, url?: string) =>
  handleRuntime(
    new ConfigService({
      CARDANO_NETWORK: network,
      ADA_HANDLE_ENABLED: 'true',
      ADA_HANDLE_API_URL: url,
    }),
  );

describe('Handle API origin', () => {
  it.each([
    ['mainnet', undefined, 'https://api.handle.me'],
    ['mainnet', '', 'https://api.handle.me'],
    ['preview', undefined, 'https://preview.api.handle.me'],
  ])('keeps the public %s origin when unset (%j)', (network, url, origin) => {
    expect(runtime(network, url)).toMatchObject({ origin, selfHosted: false });
  });

  it.each([
    [SELF_HOSTED, SELF_HOSTED],
    [`${SELF_HOSTED}/`, SELF_HOSTED],
    ['https://handles.example.org', 'https://handles.example.org'],
  ])('uses the self-hosted origin %s', (url, origin) => {
    expect(runtime('mainnet', url)).toMatchObject({ origin, selfHosted: true });
  });

  it.each([
    'http://handles.example.org',
    'http://evil.svc.cluster.local.example.org',
    'https://handles.example.org/api',
    'https://handles.example.org?key=1',
    'https://handles.example.org#top',
    'https://user:secret@handles.example.org',
    'ftp://handles.example.org',
    'handles.example.org',
  ])('refuses to start with %s', (url) => {
    expect(() => runtime('mainnet', url)).toThrow('ADA_HANDLE_API_URL');
  });
});
