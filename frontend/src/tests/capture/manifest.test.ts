// @vitest-environment node
import { expect, test } from 'vitest';
import {
  entityNamespaces,
  mboNamespaces,
  notesNamespaces,
  validateManifest,
} from '../../../scripts/weblate/manifest.mjs';
import { apiPath, client } from '../../../scripts/weblate/upload.mjs';
const catalog = {
  preferences: { title: 'Preferences' },
  governanceReference: { title: 'Action' },
  timeline: { title: 'Timeline' },
};
const screenshots = [375, 1280].map((width) => ({
  name: `1694-en-home-${width}`,
  width,
  file: `home-${width}.png`,
  keys: ['preferences.title', 'governanceReference.title', 'timeline.title'],
}));
test('requires complete namespace coverage and paired widths before uploading', () => {
  expect(validateManifest({ version: 1, screenshots }, catalog)).toBeTruthy();
  expect(() =>
    validateManifest(
      { version: 1, screenshots: screenshots.slice(0, 1) },
      catalog,
    ),
  ).toThrow('paired');
  expect(() =>
    validateManifest(
      {
        version: 1,
        screenshots: screenshots.map((s) => ({
          ...s,
          keys: ['timeline.title'],
        })),
      },
      catalog,
    ),
  ).toThrow('coverage');
  expect(() =>
    validateManifest(
      {
        version: 1,
        screenshots: [{ ...screenshots[0], file: '../secret.png' }],
      },
      catalog,
    ),
  ).toThrow('Unsafe');
});
test('never forwards a Weblate token across an API origin or redirects', () => {
  for (const value of [
    'https://evil.test/api/units/',
    'https://weblate.test/accounts/',
    '//evil.test/api/',
  ])
    expect(() => apiPath(value, 'https://weblate.test/api/')).toThrow('unsafe');
  expect(() => client('http://weblate.test/api/', 'token')).toThrow('HTTPS');
});

test('normal production output must exclude the capture runtime and route', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { checkProduction } =
    await import('../../../scripts/weblate/check-production.mjs');
  const root = await mkdtemp(join(tmpdir(), 'capture-isolation-'));
  try {
    await mkdir(join(root, 'server'));
    await mkdir(join(root, 'static'));
    await writeFile(join(root, 'server/app-paths-manifest.json'), '{}');
    const chunk = join(root, 'static/app.js');
    await writeFile(chunk, 'console.log("normal")');
    expect(await checkProduction(root)).toBe(1);
    await writeFile(chunk, 'globalThis.__1694_WEBLATE_CAPTURE__ = new Map()');
    await expect(checkProduction(root)).rejects.toThrow('leaked');
    await writeFile(chunk, 'console.log("normal")');
    await writeFile(
      join(root, 'server/app-paths-manifest.json'),
      JSON.stringify({ '/api/weblate-capture/route': 'route.js' }),
    );
    await expect(checkProduction(root)).rejects.toThrow('routes');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a catalog with Notes cannot upload a manifest that omits an entire Notes surface at either width', () => {
  const extended = {
    ...catalog,
    ...Object.fromEntries(
      notesNamespaces.map((name) => [name, { title: 'UI text' }]),
    ),
  };
  expect(() => validateManifest({ version: 1, screenshots }, extended)).toThrow(
    'Notes',
  );
  const complete = screenshots.map((screen) => ({
    ...screen,
    keys: [...screen.keys, ...notesNamespaces.map((name) => `${name}.title`)],
  }));
  expect(
    validateManifest({ version: 1, screenshots: complete }, extended),
  ).toBeTruthy();
  expect(() =>
    validateManifest(
      {
        version: 1,
        screenshots: complete.map((screen) =>
          screen.width === 375
            ? {
                ...screen,
                keys: screen.keys.filter((key) => key !== 'noteDraft.title'),
              }
            : screen,
        ),
      },
      extended,
    ),
  ).toThrow('Notes');
});

test('a catalog with governance actions requires every action namespace at both review widths', () => {
  const namespaces = [
    'governanceActionRoutes',
    'governanceActionList',
    'governanceActionDetail',
    'governanceActionCards',
    'governanceActionStates',
    'governanceActionVoters',
    'governanceActionVotes',
  ];
  const extended = {
    ...catalog,
    ...Object.fromEntries(
      namespaces.map((name) => [name, { title: 'UI text' }]),
    ),
  };
  expect(() => validateManifest({ version: 1, screenshots }, extended)).toThrow(
    'governance',
  );
  const complete = screenshots.map((image) => ({
    ...image,
    keys: [...image.keys, ...namespaces.map((name) => `${name}.title`)],
  }));
  expect(
    validateManifest({ version: 1, screenshots: complete }, extended),
  ).toBeTruthy();
  for (const namespace of namespaces)
    expect(() =>
      validateManifest(
        {
          version: 1,
          screenshots: complete.map((image) =>
            image.width === 375
              ? {
                  ...image,
                  keys: image.keys.filter(
                    (key) => key !== `${namespace}.title`,
                  ),
                }
              : image,
          ),
        },
        extended,
      ),
    ).toThrow('governance');
});

test('proposal catalogs require visible proposal surfaces at both widths', () => {
  const extended = { ...catalog, proposalComments: { title: 'Comments' } };
  expect(() => validateManifest({ version: 1, screenshots }, extended)).toThrow(
    'proposal',
  );
  const complete = screenshots.map((image) => ({
    ...image,
    keys: [...image.keys, 'proposalComments.title'],
  }));
  expect(
    validateManifest({ version: 1, screenshots: complete }, extended),
  ).toBeTruthy();
});

test('a catalog with MBOs & Groups requires each MBO namespace at both review widths', () => {
  const extended = {
    ...catalog,
    ...Object.fromEntries(
      mboNamespaces.map((name) => [name, { title: 'UI text' }]),
    ),
  };
  expect(() => validateManifest({ version: 1, screenshots }, extended)).toThrow(
    'MBOs & Groups',
  );
  const complete = screenshots.map((image) => ({
    ...image,
    keys: [...image.keys, ...mboNamespaces.map((name) => `${name}.title`)],
  }));
  expect(
    validateManifest({ version: 1, screenshots: complete }, extended),
  ).toBeTruthy();
  for (const namespace of mboNamespaces)
    expect(() =>
      validateManifest(
        {
          version: 1,
          screenshots: complete.map((image) =>
            image.width === 1280
              ? {
                  ...image,
                  keys: image.keys.filter(
                    (key) => key !== `${namespace}.title`,
                  ),
                }
              : image,
          ),
        },
        extended,
      ),
    ).toThrow(`1280px: ${namespace}`);
});

test('a catalog with Entities requires each public Entities namespace at both review widths', () => {
  const extended = {
    ...catalog,
    ...Object.fromEntries(
      entityNamespaces.map((name) => [name, { title: 'UI text' }]),
    ),
  };
  expect(() => validateManifest({ version: 1, screenshots }, extended)).toThrow(
    'Entities',
  );
  const complete = screenshots.map((image) => ({
    ...image,
    keys: [...image.keys, ...entityNamespaces.map((name) => `${name}.title`)],
  }));
  expect(
    validateManifest({ version: 1, screenshots: complete }, extended),
  ).toBeTruthy();
  for (const namespace of entityNamespaces)
    expect(() =>
      validateManifest(
        {
          version: 1,
          screenshots: complete.map((image) =>
            image.width === 375
              ? {
                  ...image,
                  keys: image.keys.filter(
                    (key) => key !== `${namespace}.title`,
                  ),
                }
              : image,
          ),
        },
        extended,
      ),
    ).toThrow(`375px: ${namespace}`);
});
