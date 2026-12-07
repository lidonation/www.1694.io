import { beforeEach, expect, test } from 'vitest';
import { blake2bHex } from 'blakejs';
import { CIP_100, createDRepVoteContext } from './drepActions/voteContext';
import { getJSONLDFromData } from './metadataProcessor';
import { buildVoteRationaleDocument } from './buildVoteRationaleDocument';
import {
  readRationaleDraft,
  readPublishedRationaleAnchor,
  saveRationaleDraft,
} from './votingCenterRationale';

const scope = { credential: 'drepA', actionRef: 'action#1', network: 0 };
beforeEach(() => localStorage.clear());

test('draft and publication are isolated by action, DRep, and network', () => {
  const text = 'A draft with line breaks\n\n**And Markdown**';
  const publication = {
    url: `ipfs://bafy${'a'.repeat(55)}`,
    hash: blake2bHex(text, undefined, 32),
  };
  expect(
    saveRationaleDraft(scope, { text, privateSource: true, publication }),
  ).toBe(true);
  expect(readRationaleDraft(scope)).toEqual({
    text,
    privateSource: true,
    publication,
  });
  expect(readPublishedRationaleAnchor(scope)).toEqual({
    anchorUrl: publication.url,
    anchorDataHash: publication.hash,
  });
  for (const other of [
    { ...scope, credential: 'drepB' },
    { ...scope, actionRef: 'action#2' },
    { ...scope, network: 1 },
  ]) {
    expect(readRationaleDraft(other)).toBeNull();
    expect(readPublishedRationaleAnchor(other)).toBeNull();
  }
  saveRationaleDraft(scope, {
    text: `${text}!`,
    privateSource: true,
    publication: null,
  });
  expect(readPublishedRationaleAnchor(scope)).toBeNull();
});

test('CIP-100 encoding is byte-identical to the existing owner flow', async () => {
  const comment = ' **Rationale**\n\nKura ya ndiyo — 賛成 👍🏽 ';
  const original = await getJSONLDFromData({
    body: { comment },
    context: { ...createDRepVoteContext(['comment']), '@language': null },
    cip: CIP_100,
  });
  expect(JSON.stringify(await buildVoteRationaleDocument(comment))).toBe(
    JSON.stringify(original.jsonld),
  );
});
