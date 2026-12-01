import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { validateManifest, imageReader } from './manifest.mjs';
import { client, syncScreenshots } from './upload.mjs';
const file = path.resolve(process.argv[2] || 'weblate-captures/manifest.json');
const manifest = validateManifest(
  JSON.parse(await readFile(file, 'utf8')),
  JSON.parse(
    await readFile(new URL('../../messages/en.json', import.meta.url), 'utf8'),
  ),
);
const project = process.env.WEBLATE_PROJECT || '1694-io';
const component = process.env.WEBLATE_COMPONENT || 'interface';
if (![project, component].every((slug) => /^[a-z0-9_-]+$/.test(slug)))
  throw new Error('Invalid Weblate project/component slug');
const baseUrl = process.env.WEBLATE_API_URL;
const result = await syncScreenshots(manifest.screenshots, {
  request: client(baseUrl, process.env.WEBLATE_TOKEN),
  baseUrl,
  translation: `translations/${project}/${component}/en/`,
  readImage: await imageReader(path.dirname(file)),
});
console.log(
  `Weblate: synchronized ${result.screenshots} screenshots and ${result.associations} unit associations`,
);
