import { NotFoundException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import { DrepService } from './drep.service';

const hash = 'a'.repeat(56);
const id = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${hash}`, 'hex')),
);
const legacyId = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(hash, 'hex')),
);
const scriptId = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`23${hash}`, 'hex')),
);
const option = 'drep_always_abstain';
const metadata = {
  drep_id: id,
  hex: `22${hash}`,
  url: 'https://example.test/profile.json',
  hash: 'b'.repeat(64),
  json_metadata: {
    body: { givenName: 'Gateway name', objectives: 'On chain' },
  },
};
const indexedMetadata = {
  ...metadata,
  json_metadata: { body: { givenName: 'Indexed name' } },
};
const detail = {
  drep_id: id,
  hex: `22${hash}`,
  amount: '9007199254740993',
  active: false,
  retired: true,
  has_script: false,
  active_epoch: null,
};
const indexed = {
  view: legacyId,
  chain_id: hash,
  voting_power: '4',
  live_stake: '12',
  epoch_no: 52,
  drep_id: 7,
  active: true,
  retired: false,
  has_script: false,
  metadata: indexedMetadata,
  given_name: 'Indexed name',
  delegation_vote_count: 2,
  governance_vote_count: 3,
};

function setup({ indexedProfile = true, enabled = true } = {}) {
  const getIndexedProfile = indexedProfile
    ? vi.fn().mockResolvedValue(indexed)
    : vi.fn().mockRejectedValue(new NotFoundException());
  const read = vi.fn<
    (
      id: string,
      resource: 'detail' | 'metadata',
      signal: AbortSignal,
    ) => Promise<unknown>
  >((_id, resource) =>
    Promise.resolve(resource === 'detail' ? detail : metadata),
  );
  const getIndexedMetadata = vi
    .fn()
    .mockResolvedValue(indexedProfile ? { metadata: indexedMetadata } : null);
  const gateway = {
    gatewayDrepProfileEnabled: enabled,
    usesCardanoGateway: true,
    readGatewayDrepProfile: read,
    getDRepInfo: vi.fn().mockResolvedValue(detail),
    getDRepDelegators: vi.fn(),
  };
  const service = Object.assign(Object.create(DrepService.prototype), {
    blockfrostService: gateway,
    drepRepository: { getSingleDrepViaVoterID: getIndexedProfile },
    governanceService: { getSingleDRep: getIndexedMetadata },
  }) as DrepService;
  return { service, gateway, read, getIndexedMetadata };
}

function anotherCredential(n: number): string {
  const bytes = Buffer.alloc(29);
  bytes[0] = 0x22;
  bytes.writeUInt32BE(n, 1);
  return bech32.encode('drep', bech32.toWords(bytes));
}

function detailReads(read: ReturnType<typeof setup>['read']) {
  return read.mock.calls.filter(([, resource]) => resource === 'detail').length;
}

function providerError(status: number) {
  return Object.assign(new Error(`Gateway HTTP ${status}`), {
    response: { status },
  });
}

describe('gateway-backed public DRep profile', () => {
  it('prefers gateway fields, preserves app data and coalesces canonical and legacy lookups', async () => {
    const { service, read } = setup();
    const [profile, content] = await Promise.all([
      service.getSingleDrepViaVoterID(legacyId),
      service.getMetadata(id),
    ]);
    expect(profile).toMatchObject({
      view: legacyId,
      retired: true,
      active: false,
      voting_power: '9007199254.740993',
      epoch_no: null,
      live_stake: '12',
      drep_id: 7,
      delegation_vote_count: 2,
      governance_vote_count: 3,
      given_name: 'Gateway name',
      metadata_url: metadata.url,
      metadata: { json_metadata: metadata.json_metadata },
    });
    expect(content).toEqual(metadata.json_metadata);
    expect(read.mock.calls.map(([id, field]) => [id, field])).toEqual([
      [id, 'detail'],
      [id, 'metadata'],
    ]);
  });

  it('can serve an uncached script credential without making up stake or app data', async () => {
    const { service, read, gateway } = setup({ indexedProfile: false });
    read.mockResolvedValueOnce({
      ...detail,
      drep_id: scriptId,
      hex: `23${hash}`,
      has_script: true,
    });
    read.mockRejectedValueOnce(providerError(404));
    await expect(
      service.getSingleDrepViaVoterID(scriptId),
    ).resolves.toMatchObject({
      view: scriptId,
      type: 'scripted',
      has_script: true,
      live_stake: null,
      delegation_vote_count: null,
      metadata: null,
    });
    await expect(service.getMetadata(scriptId)).resolves.toBeNull();
    expect(gateway.getDRepDelegators).not.toHaveBeenCalled();
  });

  it('does not request metadata for an automatic voting option', async () => {
    const { service, read } = setup({ indexedProfile: false });
    read.mockResolvedValueOnce({
      ...detail,
      drep_id: option,
      hex: null,
      active: true,
      retired: false,
    });
    await expect(
      service.getSingleDrepViaVoterID(option),
    ).resolves.toMatchObject({ view: option, type: 'voting_option' });
    expect(read.mock.calls.map(([id, field]) => [id, field])).toEqual([
      [option, 'detail'],
    ]);
  });

  it('does not apply a returned detail for the wrong credential type', async () => {
    const { service, read } = setup();
    read.mockResolvedValueOnce({
      ...detail,
      drep_id: scriptId,
      hex: `23${hash}`,
      has_script: true,
    });
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toEqual(indexed);
    expect(detailReads(read)).toBe(1);
  });

  it.each([
    { status: 404, response: 404 },
    { status: 503, response: 503 },
  ])(
    'falls back to the indexed record on $status; an unindexed credential returns $response',
    async ({ status, response }) => {
      const first = setup();
      first.read.mockRejectedValue(providerError(status));
      await expect(first.service.getSingleDrepViaVoterID(id)).resolves.toEqual(
        indexed,
      );
      const missing = setup({ indexedProfile: false });
      missing.read.mockRejectedValue(providerError(status));
      await expect(
        missing.service.getSingleDrepViaVoterID(id),
      ).rejects.toMatchObject({ status: response });
      expect(missing.gateway.getDRepInfo).not.toHaveBeenCalled();
    },
  );

  it('does not let a compatibility 404 discard a known indexed anchor', async () => {
    const { service, read, getIndexedMetadata } = setup();
    read
      .mockResolvedValueOnce(detail)
      .mockRejectedValueOnce(providerError(404));
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      given_name: 'Indexed name',
      metadata_url: indexedMetadata.url,
    });
    await expect(service.getMetadata(id)).resolves.toEqual(
      indexedMetadata.json_metadata,
    );
    getIndexedMetadata.mockResolvedValueOnce({
      metadata: { ...indexedMetadata, json_metadata: null },
      metadataUrl: indexedMetadata.url,
    });
    await expect(service.getMetadata(id)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('reuses indexed content only for the same anchor while gateway content is unavailable', async () => {
    const same = setup();
    same.read
      .mockResolvedValueOnce(detail)
      .mockResolvedValueOnce({ ...metadata, json_metadata: null });
    await expect(same.service.getMetadata(id)).resolves.toEqual(
      indexedMetadata.json_metadata,
    );
    const changed = setup();
    changed.read.mockResolvedValueOnce(detail).mockResolvedValueOnce({
      ...metadata,
      hash: 'c'.repeat(64),
      json_metadata: null,
    });
    await expect(
      changed.service.getSingleDrepViaVoterID(id),
    ).resolves.toMatchObject({
      view: legacyId,
      given_name: null,
      metadata: { json_metadata: null },
    });
    await expect(changed.service.getMetadata(id)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('keeps identity available on malformed metadata but classifies the document as invalid', async () => {
    const { service, read } = setup();
    read
      .mockResolvedValueOnce(detail)
      .mockResolvedValueOnce({ ...metadata, json_metadata: false });
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      retired: true,
      given_name: null,
      // The malformed document's source stays linkable, as on the indexed path.
      metadata_url: metadata.url,
      metadata: { url: metadata.url, hash: metadata.hash, json_metadata: null },
    });
    await expect(service.getMetadata(id)).rejects.toMatchObject({
      status: 422,
    });
  });

  it('starts the metadata read without waiting for a slow detail read', async () => {
    const { service, read } = setup();
    let release: (data: unknown) => void;
    read.mockImplementation((_id, resource) =>
      resource === 'detail'
        ? new Promise((resolve) => {
            release = resolve;
          })
        : Promise.resolve(metadata),
    );
    const pending = service.getMetadata(id);
    await vi.waitFor(() =>
      expect(read.mock.calls.map(([, resource]) => resource)).toEqual([
        'detail',
        'metadata',
      ]),
    );
    release(detail);
    await expect(pending).resolves.toEqual(metadata.json_metadata);
  });

  it('maps CIP-119 fields with the indexed contract, so blank values are null', async () => {
    const { service, read } = setup({ indexedProfile: false });
    read.mockResolvedValueOnce(detail).mockResolvedValueOnce({
      ...metadata,
      json_metadata: {
        body: { givenName: '', image: { contentUrl: '' }, objectives: 'Set' },
      },
    });
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      given_name: null,
      image_url: null,
      payment_address: null,
      objectives: 'Set',
    });
  });

  it('serves indexed profiles without starting more gateway reads at the concurrency limit', async () => {
    const { service, read } = setup();
    let release: (data: unknown) => void;
    read.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const pending = [1, 2, 3, 4].map((n) =>
      service.getSingleDrepViaVoterID(anotherCredential(n)),
    );
    try {
      await expect(
        service.getSingleDrepViaVoterID(anotherCredential(5)),
      ).resolves.toEqual(indexed);
      expect(detailReads(read)).toBe(4);
    } finally {
      release(detail);
      await Promise.all(pending);
    }
  });

  it('caps anonymous gateway lookups per instance and reopens the budget in the next hour', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
      const { service, read } = setup();
      read.mockRejectedValue(providerError(404));
      for (let n = 0; n < 301; n++)
        await service.getSingleDrepViaVoterID(anotherCredential(n));
      expect(detailReads(read)).toBe(300);
      vi.setSystemTime(new Date('2026-12-01T01:00:00Z'));
      await service.getSingleDrepViaVoterID(anotherCredential(300));
      expect(detailReads(read)).toBe(301);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the indexed profile alone when disabled and never sums gateway snapshot delegators', async () => {
    const { service, read } = setup({ enabled: false });
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toEqual(indexed);
    expect(read).not.toHaveBeenCalled();
    const missing = setup({ indexedProfile: false, enabled: false });
    await expect(
      missing.service.getSingleDrepViaVoterID(id),
    ).resolves.toMatchObject({ live_stake: null, delegation_vote_count: null });
    expect(missing.gateway.getDRepDelegators).not.toHaveBeenCalled();
  });
});
