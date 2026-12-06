import { describe, expect, it } from 'vitest';
import {
  constitutionNetwork,
  indexedConstitution,
  ledgerConstitution,
} from './constitution-source';

const document =
  'B368BDAD83C727BBFE86425575233FB914EB76D05D89497F7790CF007FD95F52';
const script = 'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64';
const url =
  'ipfs://bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e';

describe('constitution sources', () => {
  it.each([
    [
      'http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local/api/v0',
      'preview',
    ],
    [
      'http://koios-gateway-mainnet-koios-gateway.koios-gateway.svc.cluster.local/api/v0',
      'mainnet',
    ],
    ['https://cardano-preview.blockfrost.io/api/v0', 'preview'],
    ['https://cardano-mainnet.blockfrost.io/api/v0', 'mainnet'],
    ['https://cardano-preprod.blockfrost.io/api/v0', undefined],
    ['https://mainnet.example.test/api/v0', undefined],
    [undefined, undefined],
  ])('maps %s to %s', (source, network) => {
    expect(constitutionNetwork(source)).toBe(network);
  });

  it('reads the Ogmios ledger reply and normalises hashes', () => {
    expect(
      ledgerConstitution({
        jsonrpc: '2.0',
        method: 'queryLedgerState/constitution',
        result: {
          metadata: { url, hash: document },
          guardrails: { hash: script.toUpperCase() },
        },
        id: 'constitution',
      }),
    ).toEqual({
      anchor: { url, hash: document.toLowerCase() },
      guardrailsScriptHash: script,
    });
    expect(
      ledgerConstitution({
        jsonrpc: '2.0',
        id: 'constitution',
        result: { metadata: { url, hash: document }, guardrails: null },
      })?.guardrailsScriptHash,
    ).toBeNull();
  });

  it.each([
    {
      jsonrpc: '2.0',
      id: 'constitution',
      error: { code: -32000, message: 'unavailable' },
    },
    {
      jsonrpc: '2.0',
      id: 'other',
      result: { metadata: { url, hash: document } },
    },
    {
      jsonrpc: '2.0',
      id: 'constitution',
      result: { metadata: { url, hash: 'not-a-hash' } },
    },
    null,
  ])('rejects an unusable ledger reply', (reply) => {
    expect(ledgerConstitution(reply)).toBeNull();
  });

  it('reads the indexed NewConstitution document anchor and optional script', () => {
    const description = (contents: unknown) => ({
      tag: 'NewConstitution',
      contents: [null, contents],
    });
    expect(
      indexedConstitution(
        description({ anchor: { url, dataHash: document }, script }),
      ),
    ).toEqual({
      anchor: { url, hash: document.toLowerCase() },
      guardrailsScriptHash: script,
    });
    expect(
      indexedConstitution(description({ anchor: { url, dataHash: document } }))
        ?.guardrailsScriptHash,
    ).toBeNull();
    expect(indexedConstitution({ tag: 'InfoAction' })).toBeNull();
    expect(indexedConstitution(null)).toBeNull();
  });
});
