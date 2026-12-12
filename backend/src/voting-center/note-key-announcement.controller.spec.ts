import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { decodeFirstSync } from 'cbor';
import { expect, test, vi } from 'vitest';
import type { Request } from 'express';
import {
  encodeNoteKeyAnnouncement,
  publication,
} from './note-key-announcement.contract';
import { NoteKeyAnnouncementController } from './note-key-announcement.controller';

const hash = 'a4'.repeat(28);
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';

const credential = C.DRep.new_key_hash(
  C.Ed25519KeyHash.from_hex(hash),
).to_bech32(false);
const publicKey = '1c'.repeat(32);
const request = {} as Request;
const input = { credential, publicKey, version: 1 } as const;

function fixture(
  data: unknown = [],
  enabled = true,
  freshness: 'current' | 'stale' = 'current',
) {
  const require = vi.fn(() => Promise.resolve({ credential, role: 'drep' }));
  const build = vi.fn();
  const readGatewayGovernance = vi.fn(() =>
    Promise.resolve({ data, freshness }),
  );
  const get = vi.fn(() => (enabled ? 'true' : undefined));
  return {
    controller: new NoteKeyAnnouncementController(
      { require } as never,
      { build } as never,
      { readGatewayGovernance } as never,
      { get } as never,
    ),
    require,
    build,
    readGatewayGovernance,
  };
}

const latest = (version: number) => ({
  key_version: version,
  signer_proof: true,
  is_latest: true,
  valid: true,
  drep_registered: true,
  credential: { hash, kind: 0 },
});

test('encodes the gateway label and byte strings without exposing any private material', () => {
  const metadata = encodeNoteKeyAnnouncement(
    C.Ed25519KeyHash.from_hex(hash),
    publicKey,
    2,
  );
  const value = metadata.get(C.BigNum.from_str('16941'));
  expect(decodeFirstSync(value.to_bytes(), { preferMap: true })).toEqual(
    new Map<number, unknown>([
      [0, 1],
      [1, [0, Buffer.from(hash, 'hex')]],
      [2, Buffer.from(publicKey, 'hex')],
      [3, 2],
    ]),
  );
  expect(
    publication.safeParse({ ...input, signature: 'must never be submitted' })
      .success,
  ).toBe(false);
});

test('builds only sponsored DRep drafts; initial version and rotation follow indexed state', async () => {
  const initial = fixture();
  await initial.controller.build(input, request);
  expect(initial.require).toHaveBeenCalledWith(request, 'drep');
  expect(initial.readGatewayGovernance).toHaveBeenCalledWith(
    `dreps/${credential}/note-keys`,
    { latest: 'true' },
  );
  expect(initial.build).toHaveBeenCalledWith(
    request,
    expect.objectContaining({ role: 'drep' }),
    { mode: 'sponsored' },
  );
  const rotating = fixture([latest(1)]);
  await rotating.controller.build({ ...input, version: 2 }, request);
  expect(rotating.build).toHaveBeenCalledTimes(1);
  await expect(rotating.controller.build(input, request)).rejects.toThrow(
    'note_key_version_conflict',
  );
  await expect(
    initial.controller.build({ ...input, version: 2 }, request),
  ).rejects.toThrow('note_key_version_conflict');
});

test('permits a first key on a definitive ledger miss, not on a missing route', async () => {
  const { controller, readGatewayGovernance, build } = fixture();
  readGatewayGovernance
    .mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('note-keys', 404, 'not_found'),
    )
    .mockResolvedValueOnce({ data: {}, freshness: 'current' })
    .mockRejectedValueOnce(new GatewayGovernanceUnavailable('note-keys', 404));
  await controller.build(input, request);
  await expect(controller.build(input, request)).rejects.toThrow(
    'note_key_index_unavailable',
  );
  expect(build).toHaveBeenCalledTimes(1);
});

test('fails closed on unavailable, disabled and unproven gateway state', async () => {
  const disabled = fixture([], false);
  await expect(disabled.controller.build(input, request)).rejects.toThrow(
    'note_key_publication_disabled',
  );
  expect(disabled.require).not.toHaveBeenCalled();
  const invalid = fixture([{ ...latest(1), signer_proof: false }]);
  await expect(invalid.controller.build(input, request)).rejects.toThrow(
    'note_key_index_unavailable',
  );
  expect(invalid.build).not.toHaveBeenCalled();
  invalid.readGatewayGovernance.mockRejectedValueOnce(new Error('offline'));
  await expect(invalid.controller.build(input, request)).rejects.toThrow(
    'note_key_index_unavailable',
  );
  await expect(
    invalid.controller.build({ ...input, credential: 'another_drep' }, request),
  ).rejects.toThrow('note_key_credential_changed');
  expect(invalid.build).not.toHaveBeenCalled();
});

test('refuses a version derived from a stale index, which could reissue one already on chain', async () => {
  const stale = fixture([latest(1)], true, 'stale');
  await expect(
    stale.controller.build({ ...input, version: 2 }, request),
  ).rejects.toThrow('note_key_index_unavailable');
  stale.readGatewayGovernance.mockRejectedValueOnce(
    new GatewayGovernanceUnavailable('note-keys', 404, 'not_found'),
  );
  await expect(stale.controller.build(input, request)).rejects.toThrow(
    'note_key_index_unavailable',
  );
  expect(stale.readGatewayGovernance).toHaveBeenLastCalledWith('tip');
  expect(stale.build).not.toHaveBeenCalled();
});
