import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';

// Keeps the release 2.0 Emotion/MUI Lab exception list honest: every entry
// must still exist, so the list shrinks as screens are redesigned.
const listFile = path.join(process.cwd(), 'eslint.emotion-legacy.mjs');
const entries = [
  ...fs.readFileSync(listFile, 'utf8').matchAll(/'([^']+)'/g),
].map((m) => m[1].replaceAll('\\', ''));

describe('eslint.emotion-legacy.mjs', () => {
  it('lists only files that exist', () => {
    expect(entries.length).toBeGreaterThan(0);
    const missing = entries.filter(
      (f) => !fs.existsSync(path.join(process.cwd(), f)),
    );
    expect(missing).toEqual([]);
  });
});
