import { describe, expect, it } from 'vitest';
import { buildConstitutionHistory } from './constitution-history';
import type { IndexedConstitutionAction } from './constitution-history';

// Spec 13 §12.1 and Koios proposal_list: submission and lifecycle epochs.
const hashes = {
  '2.4': 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
  '2.3': '9fc568bb8ae398ff2e9b1cf7ca459c3648f865338a70248dd753aea175b0d4d4',
  '2.0': '170379f4c41a1833743837770e5bdb034c089a8edc835174e73a9c5b692676cc',
  '1.0': '2a61e2f4b63442978140c77a70daab3961b22b12b63b13949a390c097214d1c5',
};
const script = 'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64';
const url =
  'ipfs://bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e';
const ledger = (hash: string) => ({
  anchor: { url, hash },
  guardrailsScriptHash: script,
});

function action(
  tx_hash: string,
  hash: string,
  submission_epoch: number,
  blockTime: number,
  expiration_epoch: number,
  ratified_epoch: number | null,
  enacted_epoch: number | null,
  expired_epoch: number | null,
  dropped_epoch: number | null,
): IndexedConstitutionAction {
  return {
    tx_hash,
    cert_index: 0,
    submission_epoch,
    block_time: new Date(blockTime * 1000),
    expiration_epoch,
    ratified_epoch,
    enacted_epoch,
    expired_epoch,
    dropped_epoch,
    governance_description: {
      tag: 'NewConstitution',
      contents: [null, { anchor: { url, dataHash: hash }, script }],
    },
  };
}
const mainnet = [
  action(
    '8c653ee5c9800e6d31e79b5a7f7d4400c81d44717ad4db633dc18d4c07e4a4fd',
    hashes['1.0'],
    537,
    1738257458,
    544,
    541,
    542,
    null,
    null,
  ),
  action(
    '207b226e110e13bb18b119fcd313520e0fcd060b2bc9fb9a5e5bc6e94ab10f3b',
    hashes['2.0'],
    574,
    1754320120,
    581,
    null,
    null,
    581,
    582,
  ),
  action(
    'c882f194684d672316212f01efc6d28177e8965b7cd6956981fe37cc6715961e',
    hashes['2.3'],
    586,
    1759498085,
    593,
    null,
    null,
    593,
    594,
  ),
  action(
    '91a79f5c934b7c91e3027736d565080c2b6611fb8484b1156fdf16121fcfb410',
    hashes['2.4'],
    601,
    1766027860,
    608,
    608,
    609,
    null,
    null,
  ),
];

describe('constitution history', () => {
  it('maps all five mainnet versions and inclusive force ranges', () => {
    const result = buildConstitutionHistory(
      'mainnet',
      mainnet,
      ledger(hashes['2.4']),
    );
    expect(result.inForceVersionId).toBe('2.4');
    expect(
      result.versions.map((v) => [
        v.id,
        v.name,
        v.status,
        v.enteredForceEpoch,
        v.leftForceEpoch,
        v.expiryEpoch,
      ]),
    ).toEqual([
      ['2.4', 'Cardano Constitution 2 (v2.4)', 'in_force', 609, null, 608],
      ['2.3', 'Constitution v2.3', 'not_ratified', null, null, 593],
      ['2.0', 'Constitution v2.0', 'not_ratified', null, null, 581],
      ['1.0', 'Cardano Constitution 1 (v1.0)', 'replaced', 542, 608, 544],
      ['interim', 'Interim Constitution', 'replaced', 507, 541, null],
    ]);
    expect(result.versions[0]).toMatchObject({
      actionId:
        'gov_action1jxne7hynfd7frcczwumd2eggps4kvy0msjztz9t0mutpy870ksgqqp6vp3p',
      transactionReference: `${mainnet[3].tx_hash}#0`,
      anchor: { url, hash: hashes['2.4'] },
      guardrailsScriptHash: script,
      submittedAt: '2025-12-18T03:17:40.000Z',
      submittedEpoch: 601,
    });
    expect(result.versions.at(-1)).toMatchObject({
      actionId: null,
      transactionReference: null,
      submittedEpoch: null,
    });
  });

  it('follows the ledger, even when a newer indexed enactment disagrees', () => {
    const result = buildConstitutionHistory(
      'mainnet',
      mainnet,
      ledger(hashes['1.0']),
    );
    expect(result.inForceVersionId).toBe('1.0');
    expect(result.versions.filter((v) => v.status === 'in_force')).toEqual([
      expect.objectContaining({ id: '1.0', leftForceEpoch: null }),
    ]);
    expect(result.versions[0].status).toBe('unknown');
  });

  it('lists unfamiliar content and disambiguates resubmissions', () => {
    const newAction = action(
      'aa'.repeat(32),
      'b'.repeat(64),
      620,
      1766027861,
      627,
      null,
      null,
      null,
      null,
    );
    const repeated = action(
      'bb'.repeat(32),
      hashes['2.4'],
      621,
      1766027862,
      628,
      null,
      null,
      null,
      null,
    );
    const result = buildConstitutionHistory(
      'mainnet',
      [...mainnet, newAction, repeated],
      ledger(hashes['2.4']),
    );
    expect(
      result.versions
        .slice(0, 2)
        .map((v) => [v.id, v.actionId, v.name, v.status]),
    ).toEqual([
      [
        expect.stringMatching(/^gov_action1/),
        expect.stringMatching(/^gov_action1/),
        'Constitution proposed in epoch 621',
        'proposed',
      ],
      [
        expect.stringMatching(/^gov_action1/),
        expect.stringMatching(/^gov_action1/),
        'Constitution proposed in epoch 620',
        'proposed',
      ],
    ]);
    expect(result.inForceVersionId).toBe('2.4');
  });

  it('never applies the mainnet name table on Preview or guesses on ledger failure', () => {
    const result = buildConstitutionHistory(
      'preview',
      [{ ...mainnet[3], submission_epoch: 1499, enacted_epoch: 1501 }],
      null,
    );
    expect(result).toMatchObject({
      ledgerStatus: 'unavailable',
      inForceVersionId: null,
    });
    expect(result.versions[0]).toMatchObject({
      id: result.versions[0].actionId,
      status: 'unknown',
    });
    expect(result.versions[1].enteredForceEpoch).toBe(646);
    expect(
      buildConstitutionHistory('preview', [], ledger('a'.repeat(64)))
        .ledgerStatus,
    ).toBe('unmatched');
  });

  it('matches the ledger on both the document and the guardrails script', () => {
    const otherScript =
      'e8d81a081e3e04243ceccbce2e05721826a640d6cdc835b8ec502857';
    const sameDocument = {
      ...action(
        'cc'.repeat(32),
        hashes['2.4'],
        620,
        1766027861,
        627,
        null,
        null,
        null,
        null,
      ),
      governance_description: {
        tag: 'NewConstitution',
        contents: [
          null,
          { anchor: { url, dataHash: hashes['2.4'] }, script: otherScript },
        ],
      },
    };
    const newScript = {
      anchor: { url, hash: hashes['2.4'] },
      guardrailsScriptHash: otherScript,
    };

    const unmatched = buildConstitutionHistory('mainnet', mainnet, newScript);
    expect(unmatched).toMatchObject({
      ledgerStatus: 'unmatched',
      inForceVersionId: null,
    });
    expect(unmatched.versions[0]).toMatchObject({
      id: '2.4',
      status: 'unknown',
      guardrailsScriptHash: script,
    });

    const lagging = buildConstitutionHistory(
      'mainnet',
      [...mainnet, sameDocument],
      newScript,
    );
    expect(lagging.inForceVersionId).toBe(lagging.versions[0].id);
    expect(lagging.versions[0].actionId).toMatch(/^gov_action1/);
    expect(lagging.versions[0]).toMatchObject({
      status: 'in_force',
      guardrailsScriptHash: otherScript,
    });
    expect(lagging.versions[1]).toMatchObject({
      id: '2.4',
      status: 'unknown',
      guardrailsScriptHash: script,
    });
  });
});
