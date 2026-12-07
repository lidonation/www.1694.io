import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rm, readFile } from 'node:fs/promises';
import { validateManifest } from './manifest.mjs';
const env = { ...process.env, WEBLATE_CAPTURE: '1' };
delete env.WEBLATE_TOKEN;
for (const name of Object.keys(env))
  if (/(PROFILE|VOTES|TIMELINE)_BROWSER_(REUSE_BUILD|API_PORT)/.test(name))
    delete env[name];
await rm('weblate-captures', { recursive: true, force: true });
let child;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    child?.kill(signal);
  });
// Builds share .next and ports embedded in their bundles; do not parallelize.
for (const script of [
  'test-profile-browser',
  'test-directory-browser',
  'test-timeline-browser',
  'test-votes-browser',
  'test-note-composer-browser',
  'test-action-locales-browser',
  'test-proposal-locales-browser',
  'test-mbo-directory',
  'test-entities-directory-browser',
]) {
  const suite = script.replace(/^test-|-browser$/g, '');
  child = spawn(process.execPath, [`scripts/${script}.mjs`], {
    env,
    stdio: 'inherit',
  });
  const [code] = await once(child, 'exit');
  if (code !== 0) throw new Error(`${suite} capture failed (${code})`);
}
const manifest = validateManifest(
  JSON.parse(await readFile('weblate-captures/manifest.json', 'utf8')),
  JSON.parse(await readFile('messages/en.json', 'utf8')),
);
console.log(
  `Validated ${manifest.screenshots.length} named English screenshots with paired widths and mandatory namespace coverage`,
);
