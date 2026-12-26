import { bech32 } from 'bech32';
import { blake2bHex } from 'blakejs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrepService } from './drep.service';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { clearUnverifiedDrepNames } from './unverified-drep-name';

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
const detail = {
  drep_id: id,
  hex: `22${hash}`,
  amount: '9007199254740993',
  active: false,
  retired: true,
  has_script: false,
  active_epoch: null,
};
const claim = { drep_id: 7 };

function setup({ indexedProfile = true } = {}) {
  const getIndexedProfile = vi
    .fn()
    .mockResolvedValue(indexedProfile ? claim : undefined);
  const read = vi.fn<
    (
      id: string,
      resource: 'detail' | 'metadata',
      signal: AbortSignal,
    ) => Promise<unknown>
  >((_id, resource) =>
    Promise.resolve(resource === 'detail' ? detail : metadata),
  );
  const gateway = {
    readGatewayDrepProfile: read,
    readGatewayGovernance: vi.fn(),
    getDRepInfo: vi.fn().mockResolvedValue(detail),
    getDRepDelegators: vi.fn(),
  };
  const fetchMetadata =
    vi.fn<(url: string, timeout: number) => Promise<Buffer>>();
  const getLinkedEntity = vi.fn().mockResolvedValue(null);
  const service = Object.assign(Object.create(DrepService.prototype), {
    blockfrostService: gateway,
    drepRepository: { getProfileClaim: getIndexedProfile, getLinkedEntity },
    metadataFetcher: { fetch: fetchMetadata },
  }) as DrepService;
  return { service, gateway, read, fetchMetadata, getLinkedEntity };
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
  it('names the linked entity, and serves the profile without one when unlinked or unreadable', async () => {
    const { service, getLinkedEntity } = setup();
    const entity = { slug: 'org', name: 'Org', kind: 'organisation' };
    getLinkedEntity.mockResolvedValueOnce(entity);
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      entity,
    });
    expect(await service.getSingleDrepViaVoterID(id)).not.toHaveProperty(
      'entity',
    );
    getLinkedEntity.mockRejectedValueOnce(new Error('database down'));
    expect(await service.getSingleDrepViaVoterID(id)).not.toHaveProperty(
      'entity',
    );
  });
  it('prefers gateway fields, preserves app data and coalesces canonical and legacy lookups', async () => {
    const { service, read, gateway } = setup();
    gateway.readGatewayGovernance.mockResolvedValue({
      data: [{ drep_id: id, delegating_addresses: 2178 }],
    });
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
      live_stake: null,
      drep_id: 7,
      delegation_vote_count: 2178,
      governance_vote_count: null,
      given_name: 'Gateway name',
      metadata_url: metadata.url,
      metadata: { json_metadata: metadata.json_metadata },
    });
    expect(content).toEqual(metadata.json_metadata);
    expect(gateway.readGatewayGovernance).toHaveBeenCalledWith(
      'drep-directory',
      { drep: id },
      expect.any(AbortSignal),
    );
    expect(gateway.getDRepDelegators).not.toHaveBeenCalled();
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

  it('preserves a zero count for an automatic option without requesting metadata', async () => {
    const { service, read, gateway } = setup({ indexedProfile: false });
    gateway.readGatewayGovernance.mockResolvedValue({
      data: [{ drep_id: option, delegating_addresses: 0 }],
    });
    read.mockResolvedValueOnce({
      ...detail,
      drep_id: option,
      hex: null,
      active: true,
      retired: false,
    });
    await expect(
      service.getSingleDrepViaVoterID(option),
    ).resolves.toMatchObject({
      view: option,
      type: 'voting_option',
      delegation_vote_count: 0,
    });
    expect(read.mock.calls.map(([id, field]) => [id, field])).toEqual([
      [option, 'detail'],
    ]);
  });

  it.each([
    { data: [] },
    { data: [{ drep_id: scriptId, delegating_addresses: 4 }] },
    { data: [{ drep_id: id, delegating_addresses: -1 }] },
  ])(
    'does not infer a count from an unusable directory response: %j',
    async (response) => {
      const { service, gateway } = setup();
      gateway.readGatewayGovernance.mockResolvedValue(response);
      await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
        delegation_vote_count: null,
      });
    },
  );

  it('keeps the profile available when the directory lookup fails', async () => {
    const { service, gateway } = setup();
    gateway.readGatewayGovernance.mockRejectedValue(providerError(503));
    await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
      delegation_vote_count: null,
      given_name: 'Gateway name',
    });
  });

  it('reports a returned detail for the wrong credential type as unavailable, never the indexed record', async () => {
    const { service, read } = setup();
    read.mockResolvedValueOnce({
      ...detail,
      drep_id: scriptId,
      hex: `23${hash}`,
      has_script: true,
    });
    await expect(service.getSingleDrepViaVoterID(id)).rejects.toMatchObject({
      status: 503,
    });
    expect(detailReads(read)).toBe(1);
  });

  it.each([404, 503])(
    'answers a gateway %s with the same status, never the indexed record',
    async (status) => {
      for (const indexedProfile of [true, false]) {
        const { service, read, gateway } = setup({ indexedProfile });
        read.mockRejectedValue(providerError(status));
        await expect(service.getSingleDrepViaVoterID(id)).rejects.toMatchObject(
          { status },
        );
        if (status === 404)
          await expect(service.getMetadata(id)).resolves.toBeNull();
        else
          await expect(service.getMetadata(id)).rejects.toMatchObject({
            status,
          });
        expect(gateway.getDRepInfo).not.toHaveBeenCalled();
      }
    },
  );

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

  it.each([
    [404, 'missing'],
    [422, 'invalid'],
    [500, 'unavailable'],
  ])(
    'tells a failed metadata read from a DRep that published none: %i',
    async (status, metadata_status) => {
      const { service, read } = setup();
      read
        .mockResolvedValueOnce(detail)
        .mockRejectedValueOnce({ response: { status } });
      await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
        metadata: null,
        metadata_url: null,
        metadata_status,
      });
    },
  );

  describe('published IPFS metadata recovery', () => {
    const cid = 'QmfFEyA3CjkH8yf5wJDJ3vEsaZAVwqMfHyBic4LjWwz7m8';
    const legacyUrl = `https://ipfs.io/ipfs/${cid}`;
    const nativeUrl = `ipfs://${cid}`;
    const bytes = Buffer.from('{ "body": { "givenName": "Recovered" } }\n');
    const published = {
      ...metadata,
      url: legacyUrl,
      hash: blake2bHex(bytes, undefined, 32),
      json_metadata: null,
    };

    it.each([legacyUrl, nativeUrl])(
      'recovers %s without changing its on-chain anchor',
      async (url) => {
        const { service, read, fetchMetadata } = setup();
        read
          .mockResolvedValueOnce(detail)
          .mockResolvedValueOnce({ ...published, url });
        fetchMetadata.mockResolvedValue(bytes);
        const document = { body: { givenName: 'Recovered' } };
        await Promise.all([
          expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
            given_name: 'Recovered',
            metadata: { url, hash: published.hash, json_metadata: document },
          }),
          expect(service.getMetadata(id)).resolves.toEqual(document),
        ]);
        expect(fetchMetadata).toHaveBeenCalledExactlyOnceWith(nativeUrl, 2500);
      },
    );

    it.each([
      [
        'hash mismatch',
        Buffer.from('{"body":{"givenName":"Wrong"}}'),
        published.hash,
      ],
      [
        'invalid document',
        Buffer.from('{"body":[]}'),
        blake2bHex('{"body":[]}', undefined, 32),
      ],
    ] as const)(
      'rejects recovered bytes on %s',
      async (_label, payload, hash) => {
        const { service, read, fetchMetadata } = setup();
        read
          .mockResolvedValueOnce(detail)
          .mockResolvedValueOnce({ ...published, hash });
        fetchMetadata.mockResolvedValue(payload);
        await expect(service.getMetadata(id)).rejects.toMatchObject({
          status: 422,
        });
        await expect(
          service.getSingleDrepViaVoterID(id),
        ).resolves.toMatchObject({
          metadata: { url: legacyUrl, hash, json_metadata: null },
        });
      },
    );

    it('does not recover arbitrary HTTPS or known-invalid anchors', async () => {
      for (const [anchor, status] of [
        [{ ...published, url: `https://example.test/ipfs/${cid}` }, 503],
        [{ ...published, error: { code: 'HASH_MISMATCH' } }, 422],
      ] as const) {
        const { service, read, fetchMetadata } = setup();
        read.mockResolvedValueOnce(detail).mockResolvedValueOnce(anchor);
        await expect(service.getMetadata(id)).rejects.toMatchObject({ status });
        expect(fetchMetadata).not.toHaveBeenCalled();
      }
    });

    it('keeps the anchor unavailable if the IPFS request fails', async () => {
      const { service, read, fetchMetadata } = setup();
      read.mockResolvedValueOnce(detail).mockResolvedValueOnce(published);
      fetchMetadata.mockRejectedValue(new Error('offline'));
      await expect(service.getMetadata(id)).rejects.toMatchObject({
        status: 503,
      });
      await expect(service.getSingleDrepViaVoterID(id)).resolves.toMatchObject({
        metadata: { url: legacyUrl, hash: published.hash, json_metadata: null },
      });
    });
  });

  it('serves only the name of a hash-mismatched document, flagged unverified', async () => {
    clearUnverifiedDrepNames();
    const { service, read, fetchMetadata } = setup();
    read.mockResolvedValueOnce(detail).mockResolvedValueOnce({
      ...metadata,
      json_metadata: null,
      error: { code: 'HASH_MISMATCH' },
    });
    fetchMetadata.mockResolvedValue(
      Buffer.from(
        JSON.stringify({
          body: { givenName: 'Everstake', objectives: 'Changed later' },
        }),
      ),
    );
    const profile = await service.getSingleDrepViaVoterID(id);
    expect(profile).toMatchObject({
      unverified_name: 'Everstake',
      given_name: null,
      objectives: null,
      metadata: { url: metadata.url, json_metadata: null },
    });
    expect(fetchMetadata).toHaveBeenCalledWith(metadata.url, 2_500);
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

  it('reads the gateway for more than four distinct DReps at once', async () => {
    const { service, read } = setup();
    let release: (data: unknown) => void = () => undefined;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    read.mockImplementation((_id, resource) =>
      resource === 'detail' ? held : Promise.resolve(metadata),
    );
    const pending = Array.from({ length: 12 }, (_, n) =>
      service.getSingleDrepViaVoterID(anotherCredential(n)).then(
        () => 200,
        (error: { status: number }) => error.status,
      ),
    );
    await vi.waitFor(() => expect(detailReads(read)).toBe(12));
    release(detail);
    // The shared detail fixture belongs to another credential, so every
    // lookup completes as unavailable; none is refused before the gateway.
    expect(await Promise.all(pending)).toHaveLength(12);
    expect(detailReads(read)).toBe(12);
  });

  it('shares one in-flight load between concurrent requests for the same DRep', async () => {
    const { service, read } = setup();
    let release: (data: unknown) => void = () => undefined;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    read.mockImplementation((_id, resource) =>
      resource === 'detail' ? held : Promise.resolve(metadata),
    );
    const first = service.getSingleDrepViaVoterID(id);
    await vi.waitFor(() => expect(detailReads(read)).toBe(1));
    const rest = Array.from({ length: 7 }, () =>
      service.getSingleDrepViaVoterID(id),
    );
    release(detail);
    await Promise.all([first, ...rest]);
    expect(detailReads(read)).toBe(1);
  });

  it('sends more than 300 lookups an hour to the gateway', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
      const { service, read } = setup();
      read.mockRejectedValue(providerError(404));
      const status = (n: number) =>
        service.getSingleDrepViaVoterID(anotherCredential(n)).then(
          () => 200,
          (error: { status: number }) => error.status,
        );
      for (let n = 0; n < 400; n++) expect(await status(n)).toBe(404);
      expect(detailReads(read)).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the profile cache bounded and evicts the oldest entries', async () => {
    const { service, read } = setup();
    read.mockRejectedValue(providerError(404));
    const status = (n: number) =>
      service.getSingleDrepViaVoterID(anotherCredential(n)).then(
        () => 200,
        (error: { status: number }) => error.status,
      );
    for (let n = 0; n < 65; n++) await status(n);
    expect(detailReads(read)).toBe(65);
    // The newest results are still cached; the oldest was evicted.
    await status(64);
    expect(detailReads(read)).toBe(65);
    await status(0);
    expect(detailReads(read)).toBe(66);
  });
});

describe('DRep registration state from the gateway', () => {
  it('reports registration from the gateway detail, never the sync tables', async () => {
    const { service } = setup();
    await expect(service.isDrepRegistered(id)).resolves.toEqual({
      registered: false,
      retired: true,
      deposit: null,
      view: id,
    });
    const fresh = setup();
    fresh.read.mockImplementation((_id, resource) =>
      Promise.resolve(
        resource === 'detail' ? { ...detail, retired: false } : metadata,
      ),
    );
    await expect(fresh.service.isDrepRegistered(id)).resolves.toMatchObject({
      registered: true,
    });
  });

  it('is unregistered for an unknown DRep and unavailable when the gateway fails', async () => {
    const missing = setup();
    missing.read.mockRejectedValue(providerError(404));
    await expect(missing.service.isDrepRegistered(id)).resolves.toMatchObject({
      registered: false,
    });
    const down = setup();
    down.read.mockRejectedValue(providerError(503));
    await expect(down.service.isDrepRegistered(id)).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('observed live stake on public profiles', () => {
  const asOf = '2026-12-12T02:25:00Z';
  beforeEach(() => {
    resetProfileMetricsCache();
    vi.stubEnv('CARDANO_NETWORK', 'preview');
  });
  afterEach(() => {
    resetProfileMetricsCache();
    vi.unstubAllEnvs();
  });

  function withStake(epoch = 5, previousEpoch = 4) {
    const { service, gateway } = setup();
    const readLive = vi.fn().mockResolvedValue({
      dreps: {
        [id]: {
          lovelace: '0',
          as_of: asOf,
          epoch,
          previous_epoch: {
            lovelace: '2500000',
            as_of: asOf,
            epoch: previousEpoch,
          },
        },
      },
      network_total: null,
    });
    Object.assign(gateway, {
      readGatewayLiveStake: readLive,
      readGatewayGovernance: vi.fn(async (route: string) => {
        if (route === 'tip') return { epoch: 5, data: { network: 'preview' } };
        return { data: [{ epoch: 4, amount: '1000000' }] };
      }),
    });
    return { service, readLive };
  }

  it('joins a legacy alias and retains zero with its previous-epoch observation', async () => {
    const { service } = withStake();
    await expect(
      service.getSingleDrepViaVoterID(legacyId),
    ).resolves.toMatchObject({
      live_stake: '0.000000',
      live_stake_as_of: asOf,
      profile_metrics: {
        current_epoch: 5,
        previous_epoch: {
          epoch: 4,
          voting_power: 1,
          live_stake: 2.5,
          live_stake_as_of: asOf,
        },
      },
    });
  });

  it.each([
    [4, 3],
    [5, 3],
  ])('does not compare mismatched epochs %s/%s', async (epoch, previous) => {
    const { service } = withStake(epoch, previous);
    const profile = await service.getSingleDrepViaVoterID(id);
    expect(profile.live_stake).toBe('0.000000');
    expect(profile).not.toHaveProperty(
      'profile_metrics.previous_epoch.live_stake',
    );
  });

  it('keeps the profile available without inventing stake when the projection fails', async () => {
    const { service, readLive } = withStake();
    readLive.mockRejectedValue(new Error('offline'));
    const profile = await service.getSingleDrepViaVoterID(id);
    expect(profile.live_stake).toBeNull();
    expect(profile).not.toHaveProperty('live_stake_as_of');
    expect(profile).not.toHaveProperty(
      'profile_metrics.previous_epoch.live_stake',
    );
  });
});
