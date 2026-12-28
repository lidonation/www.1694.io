// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { urls } from '@/constants/urls';
import {
  DOCUMENT_PUBLIC_ENV_GLOBAL,
  documentPublicEnv,
  documentPublicEnvScript,
} from '@/lib/publicEnv';

afterEach(() => {
  delete window[DOCUMENT_PUBLIC_ENV_GLOBAL];
  vi.unstubAllEnvs();
});

describe('document public config (#735)', () => {
  it('reads urls from the document config, not a build-time value', () => {
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://ipfs.blockfrost.io/api/v0');
    window[DOCUMENT_PUBLIC_ENV_GLOBAL] = {
      ipfsGateway: 'https://ipfs.2lovelaces.com',
      apiBase: 'https://api.example.test',
    };
    expect(urls.ipfsGateway).toBe('https://ipfs.2lovelaces.com');
    expect(urls.baseServerUrl).toBe('https://api.example.test');
    expect(urls.pdfApiUrl).toBe('');
  });

  it('follows a new document config without reloading the module', () => {
    window[DOCUMENT_PUBLIC_ENV_GLOBAL] = { ipfsGateway: 'https://old.test' };
    expect(urls.ipfsGateway).toBe('https://old.test');
    window[DOCUMENT_PUBLIC_ENV_GLOBAL] = { ipfsGateway: 'https://new.test' };
    expect(urls.ipfsGateway).toBe('https://new.test');
  });

  it('serialises only configured values from the request-time env', () => {
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://ipfs.example.test');
    vi.stubEnv('NEXT_PUBLIC_PDF_BASE_URL', '');
    expect(documentPublicEnv()).toMatchObject({
      ipfsGateway: 'https://ipfs.example.test',
    });
    expect(documentPublicEnv()).not.toHaveProperty('pdfApi');
  });

  it('cannot close the script tag from a value', () => {
    const script = documentPublicEnvScript({
      apiBase: '</script><script>alert(1)</script>',
    });
    expect(script).not.toContain('</script>');
    new Function(script)();
    expect(window[DOCUMENT_PUBLIC_ENV_GLOBAL]?.apiBase).toBe(
      '</script><script>alert(1)</script>',
    );
  });

  it('keeps env key literals out of browser modules', () => {
    // The entrypoint rewrites quoted key names and the build inlines
    // process.env.<key>; either would bake a value into an immutable chunk.
    const pattern =
      /NEXT_PUBLIC_(ADA_HANDLE_ENABLED|BASE_URL_API|BASE_URL_GOVTOOL_API|BUILD_NUMBER|IPFS_GATEWAY|PDF_BASE_URL|RELEASE_VERSION)/;
    for (const file of [
      'lib/publicEnv.ts',
      'lib/adaHandleSwitch.ts',
      'constants/urls.ts',
      'components/atoms/Footer.tsx',
    ])
      expect(
        readFileSync(join(__dirname, '../..', file), 'utf8').replace(
          /^\s*(\*|\/\/).*$/gm,
          '',
        ),
      ).not.toMatch(pattern);
  });
});
