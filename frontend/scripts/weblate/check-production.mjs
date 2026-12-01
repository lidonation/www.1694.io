import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
export async function checkProduction(directory = '.next') {
  const manifest = JSON.parse(
    await readFile(
      path.join(directory, 'server/app-paths-manifest.json'),
      'utf8',
    ),
  );
  assert.ok(
    !Object.keys(manifest).some((route) => route.includes('weblate')),
    'Capture routes must not ship',
  );
  let files = 0;
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.name.endsWith('.js')) {
        const source = await readFile(file, 'utf8');
        assert.ok(
          !/__1694_WEBLATE_CAPTURE__|weblate-original-formatter|\/api\/weblate-capture/.test(
            source,
          ),
          `Capture runtime leaked into ${file}`,
        );
        files++;
      }
    }
  }
  await walk(path.join(directory, 'static'));
  await walk(path.join(directory, 'server'));
  assert.ok(files > 0, 'No production chunks inspected');
  return files;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === new URL(import.meta.url).pathname
)
  console.log(
    `Production isolation: ${await checkProduction()} chunks checked; no capture runtime or routes`,
  );
