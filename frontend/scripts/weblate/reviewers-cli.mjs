import { readdir, readFile } from 'node:fs/promises';
import { client } from './upload.mjs';
import {
  checkReviewers,
  pendingLanguages,
  syncReviewers,
  validateRegister,
} from './reviewers.mjs';

const args = new Set(process.argv.slice(2));
const unknown = [...args].filter(
  (arg) => !['--apply', '--require-complete'].includes(arg),
);
if (unknown.length) throw new Error(`Unknown option ${unknown.join(' ')}`);

const messages = new URL('../../messages/', import.meta.url);
const locales = (await readdir(messages))
  .filter((file) => file.endsWith('.json') && !file.startsWith('known-'))
  .map((file) => file.slice(0, -'.json'.length));
const register = validateRegister(
  JSON.parse(
    await readFile(new URL('reviewers.json', import.meta.url), 'utf8'),
  ),
  locales,
);
const baseUrl =
  process.env.WEBLATE_API_URL || 'https://translate.2lovelaces.com/api/';
const options = {
  request: client(baseUrl, process.env.WEBLATE_TOKEN),
  baseUrl,
};

if (args.has('--apply')) {
  const { changes } = await syncReviewers(register, options);
  console.log(
    changes.length
      ? `Weblate: ${changes.join('; ')}`
      : 'Weblate: reviewer groups already match the register',
  );
}

const { problems, notes, reviewers } = await checkReviewers(register, options);
for (const { language, reviewer, approves } of reviewers)
  console.log(
    `${language}: ${reviewer} approves ${approves.join(', ') || 'nothing yet'}`,
  );
for (const note of notes) console.log(`Note: ${note}`);
const pending = pendingLanguages(register);
if (pending.length) console.log(`Pending reviewers: ${pending.join(', ')}`);
for (const problem of problems) console.error(`Problem: ${problem}`);
if (problems.length || (args.has('--require-complete') && pending.length))
  process.exitCode = 1;
