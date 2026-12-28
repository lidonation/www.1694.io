import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { messageUnavailable } from '@/i18n/errors';
import english from '../../../messages/en.json';

const src = join(process.cwd(), 'src');

test('the missing-message text matches the English catalogue', () => {
  expect(messageUnavailable).toBe(english.common.messageUnavailable);
});

// Each import adds about 110 KiB to the pages that use it. Never add a file:
// copy the one string, or read it through useTranslations.
const known = [
  'components/review/ReviewEntities.tsx',
  'hooks/useFundingGroupCopy.ts',
  'lib/proposalMetadata.ts',
  'proxy.js',
];

test('no new file imports a whole message catalogue', () => {
  const importers = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(js|jsx|ts|tsx)$/.test(file))
    .filter((file) => !file.startsWith('tests/') && !file.includes('/dev/'))
    .filter((file) => !file.includes('.test.'))
    .filter((file) =>
      /^import (?!type )[^;]*messages\/[a-z-]+\.json'/m.test(
        readFileSync(join(src, file), 'utf8'),
      ),
    );
  expect(importers.toSorted()).toEqual(known);
});
