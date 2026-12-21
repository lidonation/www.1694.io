import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { NotFoundException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VotingCenterFeesService } from '../voting-center-fees/voting-center-fees.service';
import {
  definitionPayload,
  encodeCip179Metadata,
  responsePayload,
} from './cip179-metadata';
import { QUICKNET_CHAIN_HASH, type SurveyDraft } from './survey-build.contract';
import { SurveyBuildService } from './survey-build.service';
import {
  epochEndsAt,
  firstRoundAfter,
  paddingSize,
  surveyDefinition,
} from './survey-definition';
import { surveyVectors } from './survey-vectors.fixture';

const vectors = surveyVectors;

const platform = C.PrivateKey.generate_ed25519();
const drep = C.PrivateKey.generate_ed25519();
const wallet = C.PrivateKey.generate_ed25519();
const address = (key: C.PrivateKey) =>
  C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const platformAddress = address(platform);
const walletAddress = address(wallet).to_bech32();
const drepHash = drep.to_public().hash();
const drepIdentity = (hash = drepHash) => ({
  role: 'drep' as const,
  credential: C.DRep.new_key_hash(hash).to_bech32(true),
});
const scope = {} as Request;
const SLOT = 1200;
const NOW = 1_800_000_000;
const EPOCH = { epoch: 600, start_time: NOW - 400_000, end_time: NOW + 32_000 };
const protocol = {
  min_fee_a: 44,
  min_fee_b: 155381,
  key_deposit: '2000000',
  pool_deposit: '500000000',
  coins_per_utxo_size: '4310',
  max_val_size: 5000,
  max_tx_size: 16384,
  gov_action_lifetime: 6,
};
const utxo = C.TransactionUnspentOutput.new(
  C.TransactionInput.new(C.TransactionHash.from_hex('ee'.repeat(32)), 0),
  C.TransactionOutput.new(
    address(wallet),
    C.Value.new(C.BigNum.from_str('50000000')),
  ),
);
const selfPay = {
  mode: 'self-pay',
  wallet: { changeAddress: walletAddress, utxos: [utxo.to_hex()] },
};

const sessions = { requireSurvey: vi.fn(), requireSurveySponsorship: vi.fn() };
const chain = {
  getLatestBlock: vi.fn(),
  getEpoch: vi.fn(),
  getEpochParameters: vi.fn(),
  getAddressUtxos: vi.fn(),
};
const store = {
  save: vi.fn(),
  replaceHeld: vi.fn(),
  quota: vi.fn(),
  reserved: vi.fn(),
};
const ipfs = { uploadAttachmentToIPFS: vi.fn() };
const surveys = { detail: vi.fn() };
const fees = new VotingCenterFeesService(
  sessions as never,
  { configuredNetworkId: () => 0 } as never,
  chain as never,
  store as never,
  { get: () => platform.to_bech32() } as never,
);
const service = new SurveyBuildService(
  fees,
  chain as never,
  ipfs as never,
  surveys as never,
);

const draft = (patch: Partial<SurveyDraft> = {}): SurveyDraft => ({
  title: 'Treasury priorities',
  description: 'Tell us which work matters most this year.',
  roles: [0, 3],
  endEpoch: 610,
  questions: [{ type: 1, prompt: 'Approve?', options: ['Yes', 'No'] }],
  ...patch,
});
const read = (unsignedTx: string) => C.FixedTransaction.from_hex(unsignedTx);
const label17 = (tx: C.FixedTransaction) =>
  tx.auxiliary_data()?.metadata()?.to_hex();
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: { response?: { code?: string } }) => error.response?.code,
  );

beforeEach(() => {
  vi.clearAllMocks();
  sessions.requireSurvey.mockResolvedValue(drepIdentity());
  chain.getLatestBlock.mockResolvedValue({ slot: SLOT, time: NOW });
  chain.getEpoch.mockResolvedValue(EPOCH);
  chain.getEpochParameters.mockResolvedValue(protocol);
  chain.getAddressUtxos.mockImplementation((requested: string) =>
    Promise.resolve(
      requested === walletAddress
        ? [
            {
              address: walletAddress,
              tx_hash: 'ee'.repeat(32),
              output_index: 0,
              amount: [{ unit: 'lovelace', quantity: '50000000' }],
            },
          ]
        : [],
    ),
  );
  store.replaceHeld.mockResolvedValue('5f0b7a52-6f1e-4f43-9d4c-0c7cbd1c2f10');
  ipfs.uploadAttachmentToIPFS.mockResolvedValue({
    ipfs_hash: `bafkrei${'q'.repeat(52)}`,
  });
});

describe('create', () => {
  it('does not query the epoch for a rejected session', async () => {
    sessions.requireSurvey.mockRejectedValueOnce(new Error('signed out'));
    await expect(
      service.size(scope, { survey: draft(), payment: selfPay }),
    ).rejects.toThrow('signed out');
    expect(chain.getEpoch).not.toHaveBeenCalled();
  });

  it('rejects unconfirmed funding before publishing external text', async () => {
    chain.getAddressUtxos.mockResolvedValue([]);
    const survey = draft({
      questions: [{ type: 1, prompt: 'Vote', options: ['x'.repeat(65), 'No'] }],
    });
    expect(await code(service.build(scope, { survey, payment: selfPay }))).toBe(
      'invalid_wallet_funding',
    );
    expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
  });

  it('publishes an inline survey owned by the session key, inside this epoch', async () => {
    const built = await service.build(scope, {
      survey: draft(),
      payment: selfPay,
    });
    const tx = read(built.unsignedTx);
    expect(built.owner).toBe(drepHash.to_hex());
    expect(tx.body().required_signers()?.to_js_value()).toContain(
      drepHash.to_hex(),
    );
    expect(label17(tx)).toBe(
      encodeCip179Metadata(
        definitionPayload([
          surveyDefinition(draft(), {
            owner: drepHash.to_hex(),
            endEpoch: 610,
          }),
        ]),
      ).to_hex(),
    );
    const ttl = Number(tx.body().ttl_bignum()?.to_str());
    expect(ttl).toBeGreaterThan(SLOT);
    expect(ttl).toBeLessThan(SLOT + (EPOCH.end_time - NOW));
    expect(built).toMatchObject({
      mode: 'self-pay',
      signing: 'wallet',
      endEpoch: 610,
      size: { external: false, max: 16384 - 128 },
    });
    expect(built.presentation).toBeUndefined();
    expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
    expect(store.save).toHaveBeenCalledOnce();
    await expect(
      service.size(scope, { survey: draft(), payment: selfPay }),
    ).resolves.toMatchObject({
      ...built.size,
      fits: true,
      owner: built.owner,
      feeLovelace: built.feeLovelace,
    });
  });

  it('refuses sponsorship and lets the creator add a donation (D3)', async () => {
    expect(
      await code(
        service.build(scope, {
          survey: draft(),
          payment: { mode: 'sponsored' },
        }),
      ),
    ).toBe('creator_pays');
    expect(sessions.requireSurvey).not.toHaveBeenCalled();
    const built = await service.build(scope, {
      survey: draft(),
      payment: { ...selfPay, donationLovelace: '2000000' },
    });
    const outputs = read(built.unsignedTx).body().outputs();
    const donation = Array.from({ length: outputs.len() }, (_, i) =>
      outputs.get(i),
    ).find((o) => o.address().to_hex() === platformAddress.to_hex());
    expect(donation?.amount().coin().to_str()).toBe('2000000');
  });

  it('refuses a definition the gateway would mark invalid, naming the question', async () => {
    const refused = service.build(scope, {
      survey: draft({
        questions: [
          { type: 1, prompt: 'Approve?', options: ['Yes', 'No'] },
          { type: 2, prompt: 'Pick', options: ['a', 'b'], min: 1, max: 3 },
        ],
      }),
      payment: selfPay,
    });
    await expect(refused).rejects.toMatchObject({
      status: 422,
      response: { code: 'invalid_question', question: 1 },
    });
    expect(
      await code(
        service.build(scope, {
          survey: draft({ endEpoch: 600 }),
          payment: selfPay,
        }),
      ),
    ).toBe('end_epoch_not_future');
    expect(store.save).not.toHaveBeenCalled();
  });

  it('moves a 65-byte Japanese label to the document and anchors the uploaded bytes', async () => {
    const label = `${'あ'.repeat(21)}ab`;
    const survey = draft({
      questions: [{ type: 1, prompt: '賛成ですか', options: [label, 'No'] }],
    });
    const built = await service.build(scope, { survey, payment: selfPay });
    const [[uploaded]] = ipfs.uploadAttachmentToIPFS.mock.calls as [Buffer][];
    const hash = blake2bHex(uploaded, undefined, 32);
    const document = JSON.parse(uploaded.toString()) as {
      questions: { options: string[] }[];
    };
    expect(document.questions[0].options[0]).toBe(label);
    expect(built.presentation).toEqual({
      uri: `ipfs://bafkrei${'q'.repeat(52)}`,
      hash,
    });
    expect(built.size.external).toBe(true);
    expect(label17(read(built.unsignedTx))).toBe(
      encodeCip179Metadata(
        definitionPayload([
          surveyDefinition(survey, {
            owner: drepHash.to_hex(),
            endEpoch: 610,
            anchor: built.presentation,
          }),
        ]),
      ).to_hex(),
    );
  });

  it('agrees with the build just under the limit and refuses with the figures just over it', async () => {
    const tight = draft({ title: '', description: '' });
    const { size } = await service.size(scope, {
      survey: tight,
      payment: selfPay,
    });
    chain.getEpochParameters.mockResolvedValue({
      ...protocol,
      max_tx_size: size + 128,
    });
    const under = await service.size(scope, {
      survey: tight,
      payment: selfPay,
    });
    expect(under).toMatchObject({
      size,
      max: size,
      external: false,
      fits: true,
      externalBytes: 0,
      endEpoch: tight.endEpoch,
      owner: drepHash.to_hex(),
    });
    expect(under.feeLovelace).toMatch(/^\d+$/);
    const built = await service.build(scope, {
      survey: tight,
      payment: selfPay,
    });
    expect(built.size).toEqual({ size, max: size, external: false });
    expect(under.feeLovelace).toBe(built.feeLovelace);

    chain.getEpochParameters.mockResolvedValue({
      ...protocol,
      max_tx_size: size + 127,
    });
    const over = await service.size(scope, { survey: tight, payment: selfPay });
    expect(over).toMatchObject({ max: size - 1, external: true, fits: false });
    expect(over.size).toBeGreaterThan(size);
    await expect(
      service.build(scope, { survey: tight, payment: selfPay }),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'survey_too_large', size: over.size, max: size - 1 },
    });
    expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
  });

  it('refuses a presentation document larger than readers fetch, before uploading', async () => {
    const long = 'ことば'.repeat(80);
    const options = Array.from({ length: 256 }, (_, i) => `${i}${long}`);
    const survey = draft({
      questions: Array.from({ length: 6 }, () => ({
        type: 1 as const,
        prompt: '',
        options,
      })),
    });
    await expect(
      service.size(scope, { survey, payment: selfPay }),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'presentation_too_large', max: 1024 * 1024 },
    });
    expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
  });

  it('fixes a linked survey’s end epoch to the action expiry and names the submission epoch', async () => {
    const built = await service.build(scope, {
      survey: { ...draft(), endEpoch: undefined, linked: true },
      payment: selfPay,
    });
    expect(built).toMatchObject({ endEpoch: 606, submitActionInEpoch: 600 });
    expect(chain.getEpochParameters).toHaveBeenCalledOnce();
  });

  it('seals to the first quicknet round after the end epoch, never earlier', async () => {
    const earliest = firstRoundAfter(epochEndsAt(EPOCH, 610));
    const built = await service.build(scope, {
      survey: draft({ sealed: {} }),
      payment: selfPay,
    });
    const padding = paddingSize(draft());
    expect(built.sealed).toEqual({
      chainHash: QUICKNET_CHAIN_HASH,
      round: earliest,
      paddingSize: padding,
    });
    expect(label17(read(built.unsignedTx))).toBe(
      encodeCip179Metadata(
        definitionPayload([
          surveyDefinition(draft(), {
            owner: drepHash.to_hex(),
            endEpoch: 610,
            sealed: { round: earliest, paddingSize: padding },
          }),
        ]),
      ).to_hex(),
    );
    const later = await service.build(scope, {
      survey: draft({ sealed: { revealRound: earliest + 1000 } }),
      payment: selfPay,
    });
    expect(later.sealed?.round).toBe(earliest + 1000);
    await expect(
      service.build(scope, {
        survey: draft({ sealed: { revealRound: earliest - 1 } }),
        payment: selfPay,
      }),
    ).rejects.toMatchObject({
      response: { code: 'reveal_round_too_early', earliest },
    });
  });

  it('keeps a pool’s survey beside its vote plan for offline signing', async () => {
    const pool = C.PrivateKey.generate_ed25519().to_public().hash();
    sessions.requireSurvey.mockResolvedValue({
      role: 'spo',
      credential: pool.to_bech32('pool'),
    });
    const built = await service.build(scope, {
      survey: draft(),
      payment: selfPay,
    });
    expect(built).toMatchObject({
      signing: 'offline',
      batchId: '5f0b7a52-6f1e-4f43-9d4c-0c7cbd1c2f10',
      owner: pool.to_hex(),
    });
    expect(store.save).not.toHaveBeenCalled();
    const [, [held], , , replace] = store.replaceHeld.mock.calls[0] as [
      unknown,
      { offlineSigner: string }[],
      number,
      string | undefined,
      boolean,
    ];
    expect(replace).toBe(false);
    expect(held.offlineSigner).toBe(pool.to_hex());
    expect(Number(read(built.unsignedTx).body().ttl_bignum()?.to_str())).toBe(
      SLOT + (EPOCH.end_time - NOW) - 1,
    );
  });
});

describe('cancel', () => {
  const [vector] = vectors.sets[3].transactions.filter(
    ({ kind }) => kind === 'cancellations',
  );
  const [ref, index] = vector.payloadJson['17'][1][0] as unknown as [
    string,
    number,
  ];
  const owner = 'cd'.repeat(28);
  const survey = (patch: Record<string, unknown> = {}) => ({
    data: {
      owner: { kind: 0, hash: owner },
      end_epoch: 660,
      cancellation: null,
      ...patch,
    },
  });

  beforeEach(() => {
    sessions.requireSurvey.mockResolvedValue(
      drepIdentity(C.Ed25519KeyHash.from_hex(owner)),
    );
    surveys.detail.mockResolvedValue(survey());
  });

  it('builds the cancellation vector, signed by the owner and paid by them', async () => {
    const built = await service.cancel(scope, ref, index, { payment: selfPay });
    const tx = read(built.unsignedTx);
    expect(label17(tx)).toBe(vector.metadataCborHex);
    expect(tx.body().required_signers()?.to_js_value()).toContain(owner);
    expect(surveys.detail).toHaveBeenCalledWith(ref, index);
  });

  it('refuses another key, a closed survey, a cancelled one, and sponsorship', async () => {
    sessions.requireSurvey.mockResolvedValueOnce(drepIdentity());
    expect(
      await code(service.cancel(scope, ref, index, { payment: selfPay })),
    ).toBe('not_survey_owner');
    surveys.detail.mockResolvedValueOnce(
      survey({ owner: { kind: 1, hash: owner } }),
    );
    expect(
      await code(service.cancel(scope, ref, index, { payment: selfPay })),
    ).toBe('not_survey_owner');
    surveys.detail.mockResolvedValueOnce(survey({ end_epoch: 599 }));
    expect(
      await code(service.cancel(scope, ref, index, { payment: selfPay })),
    ).toBe('survey_closed');
    surveys.detail.mockResolvedValueOnce(
      survey({ cancellation: { tx_hash: 'ab'.repeat(32), slot: 1 } }),
    );
    await expect(
      service.cancel(scope, ref, index, { payment: selfPay }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'survey_already_cancelled' },
    });
    expect(
      await code(
        service.cancel(scope, ref, index, { payment: { mode: 'sponsored' } }),
      ),
    ).toBe('creator_pays');
    surveys.detail.mockRejectedValueOnce(
      new NotFoundException('Survey not found'),
    );
    await expect(
      service.cancel(scope, ref, index, { payment: selfPay }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(store.save).not.toHaveBeenCalled();
  });
});

describe('public answer', () => {
  const tx = 'a1'.repeat(32);
  const input = {
    ...drepIdentity(),
    payment: selfPay,
    answers: [[1, 0, 0] as [1, number, number]],
  };
  const survey = {
    valid: true,
    spec_version: 5,
    submission_mode: 0,
    end_epoch: EPOCH.epoch,
    cancellation: null,
    eligible_roles: [0],
    questions: [
      { question_index: 0, required: true, option_count: 2, type_tag: 1 },
    ],
  };

  it('builds a self-paid label-17 response requiring the DRep witness, not a governance vote', async () => {
    surveys.detail.mockResolvedValueOnce({ data: survey });
    const built = await service.answer(scope, tx, 1, input);
    expect(built.signing).toBe('wallet');
    const signed = read(built.unsignedTx);
    expect(signed.body().required_signers()?.get(0).to_hex()).toBe(
      drepHash.to_hex(),
    );
    expect(signed.body().voting_procedures()).toBeUndefined();
    expect(label17(signed)).toBe(
      encodeCip179Metadata(
        responsePayload([
          {
            survey: [tx, 1],
            role: 0,
            credential: [0, drepHash.to_hex()],
            answers: [{ type: 1, question: 0, option: 0 }],
          },
        ]),
      ).to_hex(),
    );
    expect(store.save).toHaveBeenCalledOnce();
  });

  it('uses only platform funding for a sponsored response and still requires the respondent’s DRep witness', async () => {
    surveys.detail.mockResolvedValueOnce({ data: survey });
    store.quota.mockResolvedValueOnce(0);
    store.reserved.mockResolvedValueOnce(new Set());
    chain.getAddressUtxos.mockResolvedValueOnce([
      {
        address: platformAddress.to_bech32(),
        tx_hash: 'aa'.repeat(32),
        output_index: 0,
        amount: [{ unit: 'lovelace', quantity: '50000000' }],
      },
    ]);
    const built = await service.answer(scope, tx, 1, {
      ...input,
      payment: { mode: 'sponsored' },
    });
    expect(built).toMatchObject({ mode: 'sponsored', signing: 'wallet' });
    const body = read(built.unsignedTx).body();
    expect(body.inputs().len()).toBe(1);
    expect(body.inputs().get(0).transaction_id().to_hex()).toBe(
      'aa'.repeat(32),
    );
    expect(body.required_signers()?.to_js_value()).toEqual([drepHash.to_hex()]);
    expect(sessions.requireSurveySponsorship).toHaveBeenCalledWith(
      drepIdentity(),
    );
    expect(store.save).toHaveBeenCalledWith(
      drepIdentity(),
      expect.objectContaining({ walletSigners: [drepHash.to_hex()] }),
      SLOT,
      expect.any(Number),
      platform.to_public().hash().to_hex(),
    );
  });

  it.each([
    [{ end_epoch: EPOCH.epoch - 1 }, 'survey_closed'],
    [{ cancellation: {} }, 'survey_already_cancelled'],
    [{ submission_mode: 1 }, 'survey_response_unavailable'],
    [{ eligible_roles: [3] }, 'survey_response_role_not_allowed'],
  ])(
    'refuses unavailable surveys before uploading rationale or storing a draft: %j',
    async (patch, reason) => {
      surveys.detail.mockResolvedValueOnce({ data: { ...survey, ...patch } });
      expect(
        await code(
          service.answer(scope, tx, 1, {
            ...input,
            rationale: 'Will not upload',
          }),
        ),
      ).toBe(reason);
      expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
      expect(store.save).not.toHaveBeenCalled();
    },
  );

  it('accepts exact decimal limits from the reviewed survey definition', async () => {
    const base = survey.questions[0];
    surveys.detail.mockResolvedValueOnce({
      data: {
        ...survey,
        questions: [
          {
            ...base,
            type_tag: 2,
            spec: { minSelections: '1', maxSelections: '2' },
          },
          {
            ...base,
            question_index: 1,
            type_tag: 3,
            spec: { minRanked: '1', maxRanked: '2' },
          },
          {
            ...base,
            question_index: 2,
            type_tag: 6,
            spec: { scale: { kind: 'count', count: '3' } },
          },
        ],
      },
    });
    const built = await service.answer(scope, tx, 1, {
      ...input,
      answers: [
        [2, 0, [1]],
        [3, 1, [1, 0]],
        [6, 2, [[0, '2']]],
      ],
    });
    expect(built.signing).toBe('wallet');
  });

  it('rejects invalid optional rules before publishing a rationale', async () => {
    surveys.detail.mockResolvedValueOnce({
      data: {
        ...survey,
        questions: [
          ...survey.questions,
          {
            question_index: 1,
            required: false,
            type_tag: 4,
            spec: { min: 1, max: 3, step: 0 },
          },
        ],
      },
    });
    expect(
      await code(
        service.answer(scope, tx, 1, {
          ...input,
          rationale: 'Private until prepared',
        }),
      ),
    ).toBe('survey_response_unavailable');
    expect(ipfs.uploadAttachmentToIPFS).not.toHaveBeenCalled();
  });

  it('keeps a DRep’s answer for Cardano Signer, cardano-cli or file signing when asked', async () => {
    sessions.requireSurvey.mockResolvedValueOnce(drepIdentity());
    surveys.detail.mockResolvedValueOnce({ data: survey });
    const built = await service.answer(scope, tx, 1, {
      ...input,
      signing: 'offline',
    });
    expect(built).toMatchObject({
      signing: 'offline',
      batchId: '5f0b7a52-6f1e-4f43-9d4c-0c7cbd1c2f10',
    });
    expect(store.save).not.toHaveBeenCalled();
    expect(store.replaceHeld).toHaveBeenCalled();
  });

  it('pays a DRep’s offline answer from an address signed with Cardano Signer', async () => {
    sessions.requireSurvey.mockResolvedValueOnce(drepIdentity());
    surveys.detail.mockResolvedValueOnce({ data: survey });
    const built = await service.answer(scope, tx, 1, {
      ...input,
      payment: { offlineAddress: walletAddress, donationLovelace: '2000000' },
      signing: 'offline',
    });
    expect(built).toMatchObject({ signing: 'offline', mode: 'self-pay' });
    expect(chain.getAddressUtxos).toHaveBeenCalledWith(
      walletAddress,
      expect.anything(),
    );
    expect(store.replaceHeld).toHaveBeenCalled();
  });

  it('only funds from an offline address when the answer is signed offline', async () => {
    await expect(
      service.answer(scope, tx, 1, {
        ...input,
        payment: { offlineAddress: walletAddress },
      }),
    ).rejects.toMatchObject({
      response: { code: 'offline_payment_requires_offline_signing' },
    });
  });

  it('refuses offline signing for roles without an offline witness route', async () => {
    await expect(
      service.answer(scope, tx, 1, {
        ...input,
        role: 'stakeholder',
        signing: 'offline',
      }),
    ).rejects.toMatchObject({
      response: { code: 'offline_signing_unavailable' },
    });
  });

  it('refuses a session change and a choice outside the live definition', async () => {
    expect(
      await code(
        service.answer(scope, tx, 1, { ...input, credential: 'different' }),
      ),
    ).toBe('survey_response_identity_changed');
    surveys.detail.mockResolvedValueOnce({ data: survey });
    expect(
      await code(
        service.answer(scope, tx, 1, { ...input, answers: [[1, 0, 2]] }),
      ),
    ).toBe('invalid_option');
    expect(store.save).not.toHaveBeenCalled();
  });
});
