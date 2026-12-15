// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import {
  Buffer,
  defaultChainInfo,
  mainnetClient,
  roundTime,
  timelockDecrypt,
} from 'tlock-js';
import { sealSurveyAnswer } from './sealSurveyAnswer';

type SealedVector = {
  round: number;
  paddedPlaintextHex: string;
  ciphertextBytes: number;
};
const vectors = JSON.parse(
  readFileSync(
    new URL(
      '../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  sealed: {
    drand: { chain: string };
    transactions: { items: { sealed?: SealedVector }[] }[];
  };
};
const vector = vectors.sealed.transactions
  .flatMap(({ items }) => items)
  .find(({ sealed }) => sealed)?.sealed;
if (!vector) throw new Error('Missing sealed answer vector');
const params = {
  submission_mode: 1,
  drand_chain_hash: vectors.sealed.drand.chain,
  drand_round: vector.round,
  padding_size: vector.paddedPlaintextHex.length / 2,
};
const answers = [
  { type: 1, question: 0, option: 0 },
  { type: 4, question: 1, value: 120 },
] as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('encrypts the canonical padded vector as raw age data that opens with its public beacon', async () => {
  const reveal = roundTime(defaultChainInfo, params.drand_round);
  vi.spyOn(Date, 'now').mockReturnValue(reveal - 60_000);
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/info')) return Response.json(defaultChainInfo);
    if (url.endsWith('/public/32983909'))
      return Response.json({
        round: 32983909,
        randomness:
          '128565cbddc53ae56c6f175880d2761d24c177fa91fe7333828c1a599cbea6b0',
        signature:
          'b47126d5d8ba7ee2875b7f33836e5f9bababf33a8239e07337e537db5a2c954091eb0725410f1d8a892790e29838a0df',
      });
    throw new Error('unexpected fetch');
  });
  vi.stubGlobal('fetch', fetch);
  const sealed = await sealSurveyAnswer(params, answers);
  expect(fetch).not.toHaveBeenCalled();
  const raw = Buffer.from(sealed).toString('binary');
  expect(
    raw.startsWith(
      `age-encryption.org/v1\n-> tlock ${params.drand_round} ${params.drand_chain_hash}\n`,
    ),
  ).toBe(true);
  expect(sealed).toHaveLength(vector.ciphertextBytes);
  vi.spyOn(Date, 'now').mockReturnValue(reveal + 60_000);
  const opened = await timelockDecrypt(raw, mainnetClient());
  expect(Buffer.from(opened).toString('hex')).toBe(vector.paddedPlaintextHex);
});

test('rejects ciphertext if its beacon becomes public during encryption', async () => {
  const reveal = roundTime(defaultChainInfo, params.drand_round);
  vi.spyOn(Date, 'now')
    .mockReturnValueOnce(reveal - 1)
    .mockReturnValue(reveal);
  await expect(sealSurveyAnswer(params, answers)).rejects.toThrow(
    'invalid_sealed_survey',
  );
});

test('refuses wrong mode, wrong chain, past rounds, invalid padding and overflow', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(
    roundTime(defaultChainInfo, params.drand_round) - 1,
  );
  for (const change of [
    { submission_mode: 0 },
    { drand_chain_hash: '0'.repeat(64) },
    { drand_round: params.drand_round - 1 },
    { drand_round: Number.MAX_SAFE_INTEGER },
    { padding_size: 63 },
    { padding_size: 65_600 },
  ]) {
    await expect(
      sealSurveyAnswer({ ...params, ...change }, answers),
    ).rejects.toThrow('invalid_sealed_survey');
  }
  await expect(
    sealSurveyAnswer(
      { ...params, padding_size: 64 },
      Array.from({ length: 40 }, (_, question) => ({
        type: 1,
        question,
        option: 0,
      })),
    ),
  ).rejects.toThrow('sealed_answer_too_large');
});
