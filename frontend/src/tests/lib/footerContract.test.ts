import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { NOTES_FOOTER_ENABLED } from '@/components/layout/footer';

test('Notes remains undiscoverable until the permission and journey gates land', () => {
  expect(NOTES_FOOTER_ENABLED).toBe(false);
});

test('neither header nor mobile menu links Notes around the shared gate', () => {
  for (const path of [
    'src/components/layout/header.types.ts',
    'src/components/atoms/Header.tsx',
    'src/components/layout/ExploreMenu.tsx',
    'src/components/organisms/SliderMenu.tsx',
  ]) {
    expect(readFileSync(path, 'utf8'), path).not.toContain('/dreps/notes');
  }
});
