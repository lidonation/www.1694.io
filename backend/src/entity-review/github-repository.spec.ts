import {
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findRepository, repositoryRef } from './github-repository';

describe('repositoryRef', () => {
  it.each([
    ['https://github.com/TxPipe/Pallas', 'txpipe/pallas'],
    ['github.com/txpipe/pallas/', 'txpipe/pallas'],
    ['https://www.github.com/txpipe/pallas.git', 'txpipe/pallas'],
    ['https://github.com/txpipe/pallas/tree/main?x=1#readme', 'txpipe/pallas'],
    ['https://github.com/txpipe/.github', 'txpipe/.github'],
  ])('reads %s', (address, ref) => {
    expect(repositoryRef(address)).toBe(ref);
  });

  it.each([
    'https://gitlab.com/txpipe/pallas',
    'https://github.com.example.com/txpipe/pallas',
    'https://github.com@example.com/txpipe/pallas',
    'https://user:secret@github.com/txpipe/pallas',
    'https://github.com:8443/txpipe/pallas',
    'https://gist.github.com/txpipe/pallas',
    'http://github.com/txpipe/pallas',
    'https://github.com/txpipe',
    'https://github.com/txpipe/..',
    'https://github.com/txpipe/a%2Fb',
    'txpipe/pallas',
    'javascript:alert(1)',
    '',
  ])('refuses %s', (address) => {
    expect(repositoryRef(address)).toBeNull();
  });
});

describe('findRepository', () => {
  afterEach(() => vi.unstubAllGlobals());
  const github = (clone: number, page?: number, location?: string) => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('/info/refs')
          ? new Response('refs', { status: clone })
          : new Response(null, {
              status: page,
              headers: location ? { location } : {},
            }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('asks github.com without a token and gives the current name', async () => {
    const fetch = github(200, 301, 'https://github.com/jestjs/jest');
    await expect(
      findRepository('https://github.com/facebook/jest'),
    ).resolves.toBe('jestjs/jest');
    for (const [url, init] of fetch.mock.calls as unknown as [
      string,
      RequestInit,
    ][]) {
      expect(url).toMatch(/^https:\/\/github\.com\/facebook\/jest/);
      expect(new Headers(init.headers).has('authorization')).toBe(false);
    }
  });

  it('never asks another host', async () => {
    const fetch = github(200, 200);
    await expect(
      findRepository('https://example.com/a/b'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([401, 404])('says a missing one is missing (%i)', async (status) => {
    github(status);
    await expect(
      findRepository('https://github.com/topics/react'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it.each([
    ['is limited', () => github(429)],
    ['fails', () => github(502)],
    [
      'moves it somewhere unclear',
      () => github(200, 301, 'https://example.com/a/b'),
    ],
    [
      'cannot be reached',
      () =>
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down'))),
    ],
  ])('asks to try again when GitHub %s', async (_name, arrange) => {
    arrange();
    await expect(
      findRepository('https://github.com/txpipe/pallas'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
