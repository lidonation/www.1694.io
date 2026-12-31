// @vitest-environment node
import { expect, test } from 'vitest';
import { isRepositoryAddress } from '@/lib/githubRepository';

test.each([
  ['https://github.com/TxPipe/Pallas', true],
  ['github.com/txpipe/pallas.git', true],
  [' https://www.github.com/txpipe/pallas/tree/main ', true],
  ['https://gitlab.com/txpipe/pallas', false],
  ['https://github.com.example.com/txpipe/pallas', false],
  ['https://user:secret@github.com/txpipe/pallas', false],
  ['http://github.com/txpipe/pallas', false],
  ['https://github.com/txpipe', false],
  ['txpipe/pallas', false],
  ['', false],
])('%s', (address, expected) => {
  expect(isRepositoryAddress(address)).toBe(expected);
});
