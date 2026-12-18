/**
 * @vitest-environment node
 *
 * Pins the Mesh implementation to the encodings the removed
 * `@emurgo/cardano-serialization-lib-asmjs` code produced.
 *
 * `cslFixtures.json` was generated once, before CSL was removed, by running
 * the release/2.0.0 (9040d81c) CSL code paths — the certificate/vote builders
 * in globalContext, `buildFinalTx`, `prepExpiredTxn`, `getUtxos`, wallet
 * witness assembly, the login-file reward address and `convertAddressToBech32`
 * — with fixed keys (Ed25519 seeds 0x01…, 0x02…, 0x03…, 0x04…), fixed Preview
 * protocol parameters, a fixed clock and a single ADA-only UTxO so CSL's
 * random coin selection was deterministic. CSL 17.0.0's Node build was used
 * because the asm.js build fails coin selection under Node 26 (it throws a raw
 * pointer); both builds come from the same Rust source.
 */
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { bech32 } from 'bech32';
import { computeAuxiliaryDataHash, Serialization } from '@meshsdk/core-cst';
import F from './cslFixtures.json';
import {
  addressBech32ToHex,
  addressHexToBech32,
  networkIdFromRewardAddress,
  rewardAddressFromStakePublicKey,
} from '@/lib/cardano/address';
import {
  drepDeregistrationCertificate,
  drepUpdateCertificate,
  drepVote,
  GovernanceTxPart,
  stakeRegistrationCertificate,
  voteDelegationCertificate,
} from '@/lib/cardano/governance';
import {
  assembleSignedTransaction,
  buildExpiredLoginTransaction,
  buildGovernanceTransaction,
  createMeshTxBuilder,
  estimateTtlSlot,
  filterAdaOnlyUtxos,
  firstVkeyWitness,
  parseTransactionCbor,
  summarizeUtxo,
  transactionId,
  utxoFromCbor,
  utxoFromStandardized,
} from '@/lib/cardano/transaction';
import { generateAnchor } from '@/lib/generateAnchor';
import { convertAddressToBech32 } from '@/lib/utils';
import type { Protocol } from '@/models/wallet';

const protocol = F.protocol as unknown as Protocol;
const walletUtxos = F.utxos.walletCborHex.map(utxoFromCbor);
const anchor = generateAnchor(F.anchor.url, F.anchor.hash);
const stakeKeyHex = F.addresses.rewardHex;
const GOV_TX = 'c'.repeat(64);

const body = (txHex: string) =>
  Serialization.Transaction.fromCbor(Serialization.TxCBOR(txHex)).body();
const certsOf = (txHex: string) =>
  body(txHex)
    .certs()
    ?.values()
    .map((cert) => cert.toCbor()) ?? [];

const build = (parts: GovernanceTxPart[]) =>
  buildGovernanceTransaction({
    protocol,
    utxos: walletUtxos,
    changeAddress: F.addresses.baseBech32,
    parts,
    ttlSlot: F.ttl,
  });

describe('addresses (CSL Address / RewardAddress parity)', () => {
  it.each([
    ['base', F.addresses.baseHex, F.addresses.baseBech32],
    ['reward', F.addresses.rewardHex, F.addresses.rewardBech32],
    ['enterprise', F.addresses.enterpriseHex, F.addresses.enterpriseBech32],
    ['mainnet base', F.addresses.mainBaseHex, F.addresses.mainBaseBech32],
    ['mainnet reward', F.addresses.mainRewardHex, F.addresses.mainRewardBech32],
    [
      'script reward',
      F.addresses.scriptRewardHex,
      F.addresses.scriptRewardBech32,
    ],
  ])('%s hex ↔ bech32', (_name, hex, bech) => {
    expect(addressHexToBech32(hex)).toBe(bech);
    expect(addressBech32ToHex(bech)).toBe(hex);
    expect(convertAddressToBech32(hex)).toBe(bech);
  });

  it('encodes legacy (Byron) bytes with the addr prefix, as CSL did', () => {
    expect(addressHexToBech32(F.addresses.byronHex)).toBe(
      F.addresses.byronBech32,
    );
    expect(addressBech32ToHex(F.addresses.byronBech32)).toBe(
      F.addresses.byronHex,
    );
  });

  it('accepts only reward addresses as stake keys', () => {
    expect(() => stakeRegistrationCertificate(F.addresses.baseHex)).toThrow(
      'Stake key is not a reward address',
    );
    expect(() =>
      voteDelegationCertificate(
        F.addresses.enterpriseHex,
        'drep_always_abstain',
      ),
    ).toThrow('Stake key is not a reward address');
  });

  it('keeps bech32 input and rejects malformed hex like CSL did', () => {
    expect(convertAddressToBech32(F.addresses.rewardBech32)).toBe(
      F.addresses.rewardBech32,
    );
    expect(() => addressHexToBech32('00')).toThrow();
    expect(() => addressHexToBech32(`90${'00'.repeat(28)}`)).toThrow(
      'Unsupported address header type 9',
    );
    expect(() => addressHexToBech32('xyz')).toThrow('Address must be hex');
  });

  it('derives the login-file reward address from the stake public key', () => {
    expect(rewardAddressFromStakePublicKey(0, F.keys.stakePubKey)).toEqual({
      hex: F.loginFile.stakeKeyHex,
      bech32: F.loginFile.stakeKeyBech32,
      networkId: F.loginFile.networkId,
    });
    expect(rewardAddressFromStakePublicKey(1, F.keys.stakePubKey).bech32).toBe(
      F.loginFile.mainnetStakeKeyBech32,
    );
  });

  it('reads the network id of a reward address', () => {
    expect(networkIdFromRewardAddress(F.loginFile.stakeKeyBech32)).toBe(
      F.loginFile.testnetNetworkIdFromBech32,
    );
    expect(networkIdFromRewardAddress(F.loginFile.mainnetStakeKeyBech32)).toBe(
      F.loginFile.mainnetNetworkId,
    );
    expect(() => networkIdFromRewardAddress(F.addresses.baseBech32)).toThrow(
      'Not a reward address',
    );
  });
});

describe('UTxOs (CSL TransactionUnspentOutput parity)', () => {
  it('summarises wallet UTxOs exactly as getUtxos did', () => {
    const summaries = walletUtxos.map(summarizeUtxo);
    expect(summaries.map(({ utxo: _utxo, ...summary }) => summary)).toEqual(
      F.utxos.display,
    );
  });

  it('keeps only ADA-only UTxOs for coin selection', () => {
    expect(filterAdaOnlyUtxos(walletUtxos).map((u) => u.input)).toEqual([
      { txHash: 'a'.repeat(64), outputIndex: 0 },
    ]);
  });

  it('reads backend UTxOs with their assets', () => {
    const utxo = utxoFromStandardized({
      ...F.utxos.blockfrost,
      block: '',
      data_hash: null,
      inline_datum: null,
      reference_script_hash: null,
    });
    expect(utxo).toEqual(utxoFromCbor(F.utxos.blockfrostDerivedCborHex));
  });
});

describe('certificates and votes (byte parity with CSL)', () => {
  it.each([
    [
      'vote delegation to drep1',
      F.keys.targetDrep,
      F.certificates.voteDelegationDrep,
    ],
    [
      'vote delegation to key hash',
      F.keys.targetDrepHex,
      F.certificates.voteDelegationHex,
    ],
    [
      'vote delegation to abstain',
      'drep_always_abstain',
      F.certificates.voteDelegationAbstain,
    ],
    [
      'vote delegation to no confidence',
      'drep_always_no_confidence',
      F.certificates.voteDelegationNoConfidence,
    ],
  ])('%s', async (_name, target, expected) => {
    const tx = await build([voteDelegationCertificate(stakeKeyHex, target)]);
    expect(certsOf(tx)).toEqual([expected]);
  });

  it('DRep retirement keeps the deposit refund', async () => {
    const tx = await build([
      drepDeregistrationCertificate(F.keys.drepIdHex, '500000000'),
    ]);
    expect(certsOf(tx)).toEqual([F.certificates.drepDeregistration]);
  });

  it.each([
    ['with anchor', anchor, F.certificates.drepUpdateWithAnchor],
    ['without anchor', undefined, F.certificates.drepUpdateNoAnchor],
  ])('DRep update %s', async (_name, a, expected) => {
    const tx = await build([drepUpdateCertificate(F.keys.drepIdHex, a)]);
    expect(certsOf(tx)).toEqual([expected]);
  });

  it.each([
    ['Yes', 0, anchor, F.votes.yesWithAnchor],
    ['no', 3, undefined, F.votes.noNoAnchor],
    ['abstain', 1, undefined, F.votes.abstain],
  ])('DRep vote %s', async (choice, index, a, expected) => {
    const tx = await build([
      drepVote({
        drepKeyHashHex: F.keys.drepIdHex,
        govActionTxHash: GOV_TX,
        govActionIndex: index,
        choice,
        anchor: a,
      }),
    ]);
    expect(body(tx).votingProcedures()?.toCbor()).toBe(expected);
  });

  it('stake registration: intentional change from Conway reg_cert (7) to stake_registration (0)', async () => {
    const tx = await build([
      stakeRegistrationCertificate(stakeKeyHex),
      voteDelegationCertificate(stakeKeyHex, F.keys.targetDrep),
    ]);
    const [registration, delegation] = certsOf(tx);
    // CSL: [7, key-hash credential, 2 ADA deposit]
    expect(F.certificates.stakeRegistration).toBe(
      `83078200581c${F.keys.stakeKeyHash}1a001e8480`,
    );
    // Mesh: [0, key-hash credential]; the ledger charges the same key deposit.
    expect(registration).toBe(`82008200581c${F.keys.stakeKeyHash}`);
    expect(delegation).toBe(F.certificates.voteDelegationDrep);
    // Deposit still leaves the wallet: inputs = change + fee + key deposit.
    const b = body(tx);
    const change = b.outputs()[0].amount().coin();
    expect(change + b.fee() + BigInt(protocol.key_deposit)).toBe(
      BigInt(100000000),
    );
  });
});

describe('full transactions', () => {
  const fixtureBody = (name: keyof typeof F.transactions) =>
    body(F.transactions[name].txHex);

  // Mesh sizes the fee for exactly the witnesses it expects (the signed tx
  // below is the same size as Mesh's mock), CSL padded its estimate by 4
  // bytes. Everything else is identical, so the fee is 4 × min_fee_a lower and
  // the change 176 lovelace higher.
  const CSL_FEE_PADDING = BigInt(4) * BigInt(F.protocol.min_fee_a);

  it.each([
    [
      'delegateAbstain',
      () => [voteDelegationCertificate(stakeKeyHex, 'drep_always_abstain')],
    ],
    [
      'delegateNoConfidence',
      () => [
        voteDelegationCertificate(stakeKeyHex, 'drep_always_no_confidence'),
      ],
    ],
    [
      'delegateHexTarget',
      () => [voteDelegationCertificate(stakeKeyHex, F.keys.targetDrepHex)],
    ],
    [
      'retireSoleVoterThenDelegate',
      () => [
        drepDeregistrationCertificate(F.keys.drepIdHex, '500000000'),
        voteDelegationCertificate(stakeKeyHex, F.keys.targetDrep),
      ],
    ],
    [
      'drepUpdateWithAnchor',
      () => [drepUpdateCertificate(F.keys.drepIdHex, anchor)],
    ],
    ['drepUpdateNoAnchor', () => [drepUpdateCertificate(F.keys.drepIdHex)]],
    [
      'voteYesWithAnchor',
      () => [
        drepVote({
          drepKeyHashHex: F.keys.drepIdHex,
          govActionTxHash: GOV_TX,
          govActionIndex: 0,
          choice: 'Yes',
          anchor,
        }),
      ],
    ],
    [
      'voteNoNoAnchor',
      () => [
        drepVote({
          drepKeyHashHex: F.keys.drepIdHex,
          govActionTxHash: GOV_TX,
          govActionIndex: 3,
          choice: 'no',
        }),
      ],
    ],
    [
      'voteAbstain',
      () => [
        drepVote({
          drepKeyHashHex: F.keys.drepIdHex,
          govActionTxHash: GOV_TX,
          govActionIndex: 1,
          choice: 'abstain',
        }),
      ],
    ],
  ] as const)(
    '%s matches CSL apart from the fee padding',
    async (name, parts) => {
      vi.stubEnv('NEXT_PUBLIC_NETWORK_MODE', 'mainnet');
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });
      const tx = await build([...parts()]);
      const mesh = body(tx);
      const csl = fixtureBody(name);
      expect(mesh.inputs().toCbor()).toBe(csl.inputs().toCbor());
      expect(mesh.ttl()).toBe(csl.ttl());
      expect(mesh.certs()?.toCbor()).toBe(csl.certs()?.toCbor());
      expect(mesh.votingProcedures()?.toCbor()).toBe(
        csl.votingProcedures()?.toCbor(),
      );
      expect(mesh.auxiliaryDataHash()).toBeUndefined();
      expect(csl.fee() - mesh.fee()).toBe(CSL_FEE_PADDING);
      const [meshChange] = mesh.outputs();
      const [cslChange] = csl.outputs();
      expect(meshChange.address().toBech32()).toBe(F.addresses.baseBech32);
      expect(meshChange.amount().coin() - cslChange.amount().coin()).toBe(
        CSL_FEE_PADDING,
      );
      // With the fee aligned the body is byte-for-byte CSL's.
      mesh.setFee(csl.fee());
      mesh.setOutputs(csl.outputs());
      expect(mesh.toCbor()).toBe(csl.toCbor());
      // Unsigned envelope: empty witness set, valid, no auxiliary data.
      expect(tx.endsWith('a0f5f6')).toBe(true);
    },
  );

  it('keeps both deployment tokens in the minified shared image', async () => {
    const swc = await import('next/dist/build/swc');
    const ts = await import('typescript');
    const source = readFileSync(
      join(process.cwd(), 'src/lib/cardano/transaction.ts'),
      'utf8',
    ).replace(/process\.env\.(NEXT_PUBLIC_\w+)/g, '"__$1__"');
    await swc.loadBindings();
    const { code } = await swc.minify(
      ts.transpile(source, {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      }),
      { compress: true, mangle: true },
    );
    expect(code).toContain('__NEXT_PUBLIC_NETWORK_MODE__');
    expect(code).toContain('__NEXT_PUBLIC_NETWORK_ID__');
    expect(code).toContain('__NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET__');
    expect(code).toContain('ATTRIBUTION_LABEL');
  });

  it.each([
    [undefined, undefined],
    ['false', undefined],
    [
      'true',
      new Map<string, unknown>([
        ['app', '1694.io'],
        ['v', BigInt(1)],
      ]),
    ],
  ])('tags Mainnet only with the opt-in (%s)', async (optIn, expected) => {
    vi.stubEnv('NEXT_PUBLIC_NETWORK_MODE', 'mainnet');
    vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
    if (optIn) vi.stubEnv('NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET', optIn);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    expect(F.addresses.baseHex.slice(0, 2)).toBe('00');
    const mainnetChange = bech32.encode(
      'addr',
      bech32.toWords(Buffer.from(`01${F.addresses.baseHex.slice(2)}`, 'hex')),
      1000,
    );
    const tx = await buildGovernanceTransaction({
      protocol,
      utxos: walletUtxos,
      changeAddress: mainnetChange,
      parts: [voteDelegationCertificate(stakeKeyHex, F.keys.targetDrep)],
      ttlSlot: F.ttl,
    });
    const blob = Serialization.Transaction.fromCbor(Serialization.TxCBOR(tx))
      .auxiliaryData()
      ?.toCore().blob;
    expect(blob?.get(BigInt(16940))).toEqual(expected);
    // A Preview-configured image never tags a Mainnet change address.
    vi.stubEnv('NEXT_PUBLIC_NETWORK_MODE', 'preview');
    vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '0');
    const preview = await buildGovernanceTransaction({
      protocol,
      utxos: walletUtxos,
      changeAddress: mainnetChange,
      parts: [voteDelegationCertificate(stakeKeyHex, F.keys.targetDrep)],
      ttlSlot: F.ttl,
    });
    expect(body(preview).auxiliaryDataHash()).toBeUndefined();
  });

  it.each(['preview', 'mainnet', 'testnet'])(
    'balances the signed transaction on %s',
    async (network) => {
      vi.stubEnv('NEXT_PUBLIC_NETWORK_MODE', network);
      vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', network === 'mainnet' ? '1' : '0');
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });
      const tx = await build([
        drepDeregistrationCertificate(F.keys.drepIdHex, '500000000'),
        voteDelegationCertificate(stakeKeyHex, F.keys.targetDrep),
      ]);
      // payment + stake + DRep vkey witnesses: 3 × (32-byte key + 64-byte sig)
      const witness = `825820${'00'.repeat(32)}5840${'00'.repeat(64)}`;
      const signed = assembleSignedTransaction(
        tx,
        `a100d9010283${witness}${witness}${witness}`,
      );
      const decode = (hex: string) =>
        Serialization.Transaction.fromCbor(
          Serialization.TxCBOR(hex),
        ).auxiliaryData();
      expect(decode(signed)?.toCbor()).toBe(decode(tx)?.toCbor());
      expect(body(signed).auxiliaryDataHash()).toBe(
        computeAuxiliaryDataHash(decode(signed)?.toCore()),
      );
      const blob = decode(signed)?.toCore().blob;
      expect(blob?.get(BigInt(674))).toBeUndefined();
      expect(blob?.get(BigInt(16940))).toEqual(
        network === 'preview'
          ? new Map<string, unknown>([
              ['app', '1694.io'],
              ['v', BigInt(1)],
            ])
          : undefined,
      );
      const size = BigInt(signed.length / 2);
      const minFee =
        size * BigInt(F.protocol.min_fee_a) + BigInt(F.protocol.min_fee_b);
      expect(body(tx).fee()).toBeGreaterThanOrEqual(minFee);
    },
  );

  it('refuses to build without ADA-only UTxOs', async () => {
    await expect(
      buildGovernanceTransaction({
        protocol,
        utxos: walletUtxos.slice(1),
        changeAddress: F.addresses.baseBech32,
        parts: [voteDelegationCertificate(stakeKeyHex, 'drep_always_abstain')],
        ttlSlot: F.ttl,
      }),
    ).rejects.toThrow('No ADA-only UTxOs');
  });

  it('keeps the TTL estimate', () => {
    expect(estimateTtlSlot(F.meta.nowMs)).toBe(F.ttl);
  });

  it('builds the expired login transaction (TTL 1, 1 ADA to self)', async () => {
    const tx = await buildExpiredLoginTransaction({
      builder: createMeshTxBuilder(protocol),
      utxos: walletUtxos,
      outputAddress: F.addresses.baseBech32,
      changeAddress: F.addresses.baseBech32,
    });
    const mesh = body(tx);
    const csl = body(F.expiredLogin.txHex);
    expect(mesh.ttl()).toBe(1);
    expect(mesh.ttl()).toBe(csl.ttl());
    expect(mesh.certs()).toBeUndefined();
    const outputs = mesh.outputs();
    expect(outputs[0].address().toBech32()).toBe(F.addresses.baseBech32);
    expect(outputs[0].amount().coin()).toBe(BigInt(1000000));
    expect(outputs[0].toCbor()).toBe(csl.outputs()[0].toCbor());
    // Coin selection differs (CSL largest-first-multiasset chose the token
    // UTxO; Mesh's random-improve may pick either); all value returns to self.
    const spent = mesh
      .inputs()
      .values()
      .map((input) =>
        walletUtxos.find(
          (u) =>
            u.input.txHash === input.transactionId() &&
            u.input.outputIndex === Number(input.index()),
        ),
      );
    const inLovelace = spent.reduce(
      (sum, u) =>
        sum +
        BigInt(u!.output.amount.find((a) => a.unit === 'lovelace')!.quantity),
      BigInt(0),
    );
    const outLovelace = outputs.reduce(
      (s, o) => s + o.amount().coin(),
      BigInt(0),
    );
    expect(outLovelace + mesh.fee()).toBe(inLovelace);
  });
});

describe('witnesses and signed transactions', () => {
  it('assembles the signed transaction byte-for-byte as CSL did', () => {
    expect(
      assembleSignedTransaction(
        F.expiredLogin.txHex,
        F.expiredLogin.walletWitnessSetHex,
      ),
    ).toBe(F.expiredLogin.signedTxHex);
    expect(
      assembleSignedTransaction(
        F.transactions.delegateWithStakeReg.txHex,
        F.signedDelegate.walletWitnessSetHex,
      ),
    ).toBe(F.signedDelegate.signedTxHex);
  });

  it('keeps the transaction id (body bytes untouched)', () => {
    const signed = assembleSignedTransaction(
      F.transactions.delegateWithStakeReg.txHex,
      F.signedDelegate.walletWitnessSetHex,
    );
    expect(transactionId(signed)).toBe(
      F.transactions.delegateWithStakeReg.txHash,
    );
  });

  it('rejects a wallet witness set without vkeys', () => {
    expect(() => assembleSignedTransaction(F.expiredLogin.txHex, 'a0')).toThrow(
      'No vkey witnesses returned from wallet',
    );
  });

  it('reads the first vkey witness in the CSL JSON shape', () => {
    expect(firstVkeyWitness(F.expiredLogin.signedTxHex)).toEqual(
      F.expiredLogin.vkeyWitnessFromWalletSign,
    );
    expect(firstVkeyWitness(F.expiredLogin.signedTxHex)).toEqual(
      F.expiredLogin.vkeyWitnessFromSignedFile,
    );
  });

  it('keeps an uploaded signed transaction unchanged', () => {
    expect(
      parseTransactionCbor(F.signedDelegate.signedTxHex.toUpperCase()),
    ).toBe(F.signedDelegate.signedTxHex);
    expect(() => parseTransactionCbor('deadbeef')).toThrow();
  });
});

describe('anchors', () => {
  it('produces the anchor CSL encoded', async () => {
    const tx = await build([drepUpdateCertificate(F.keys.drepIdHex, anchor)]);
    expect(certsOf(tx)[0]).toContain(F.anchor.cborHex);
  });

  it('rejects anchors CSL rejected', () => {
    expect(() =>
      generateAnchor(`https://${'a'.repeat(121)}`, F.anchor.hash),
    ).toThrow();
    expect(() => generateAnchor(F.anchor.url, 'abc')).toThrow();
    expect(
      generateAnchor(`https://${'a'.repeat(120)}`, F.anchor.hash).anchorUrl,
    ).toHaveLength(128);
  });
});

describe('bundle boundary', () => {
  // Address and governance helpers run while pages render; Mesh's builder and
  // Cardano core (several MB) must stay behind the on-demand import of
  // lib/cardano/transaction.
  it.each(['address.ts', 'governance.ts', 'utxo.ts', 'constants.ts'])(
    '%s has no runtime Mesh import',
    (file) => {
      const source = readFileSync(
        join(__dirname, '../../../lib/cardano', file),
        'utf8',
      );
      expect(source).not.toMatch(/^import (?!type)[^;]*'@meshsdk\//m);
    },
  );

  it.each(['hooks/useTransactionHandler.tsx', 'context/globalContext.tsx'])(
    '%s loads lib/cardano/transaction on demand',
    (file) => {
      const source = readFileSync(join(__dirname, '../../..', file), 'utf8');
      expect(source).not.toMatch(
        /^import (?!type)[^;]*'@\/lib\/cardano\/transaction'/m,
      );
      expect(source).toContain("import('@/lib/cardano/transaction')");
    },
  );
});

describe('migration edge cases', () => {
  it.each(['zz', '0', '00'])(
    'rejects trailing transaction data %s',
    (suffix) => {
      expect(() =>
        parseTransactionCbor(F.signedDelegate.signedTxHex + suffix),
      ).toThrow();
    },
  );

  it.each([-1, 0.5, NaN, Infinity, 65536])(
    'rejects invalid governance action index %s',
    (index) => {
      expect(() =>
        drepVote({
          drepKeyHashHex: F.keys.drepIdHex,
          govActionTxHash: GOV_TX,
          govActionIndex: index,
          choice: 'yes',
        }),
      ).toThrow();
    },
  );

  it.each([0, 65535])(
    'accepts boundary governance action index %s',
    (index) => {
      expect(
        drepVote({
          drepKeyHashHex: F.keys.drepIdHex,
          govActionTxHash: GOV_TX,
          govActionIndex: index,
          choice: 'yes',
        }).govActionId.txIndex,
      ).toBe(index);
    },
  );

  it.each([
    ['drep_script', F.keys.targetDrepHex, '01'],
    ['drep', `23${F.keys.targetDrepHex}`, '01'],
    ['drep', `22${F.keys.targetDrepHex}`, '00'],
  ])('encodes delegation to %s %s', async (prefix, hex, credentialType) => {
    const target = bech32.encode(
      prefix,
      bech32.toWords(Buffer.from(hex, 'hex')),
    );
    const tx = await build([voteDelegationCertificate(stakeKeyHex, target)]);
    expect(certsOf(tx)).toEqual([
      `83098200581c${F.keys.stakeKeyHash}82${credentialType}581c${F.keys.targetDrepHex}`,
    ]);
  });
});
