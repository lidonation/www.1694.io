import { describe, expect, test } from 'vitest';
import { bech32 } from 'bech32';
import {
  externalHandoff,
  externalUrl,
  governanceActionLinks,
  explorerDestination,
  isMainnetUrl,
} from '@/lib/external/urls';
import { externalConfig } from '@/lib/external/config';
import type { Explorer, ExplorerKind, Network } from '@/lib/external/types';

const networks: Network[] = ['mainnet', 'preview'];
const explorers: Explorer[] = ['cardanoscan', 'cexplorer', 'adastat'];
const paths = {
  cardanoscan: ['transaction', 'stakekey', 'address', 'drep'],
  cexplorer: ['tx', 'stake', 'address', 'drep'],
  adastat: ['transactions', 'accounts', 'addresses', 'dreps'],
};
const kinds: ExplorerKind[] = [
  'transaction',
  'stakeAddress',
  'address',
  'drep',
];
const hash = 'ab'.repeat(32);
for (const network of networks) {
  describe(network, () => {
    test.each(
      explorers.flatMap((explorer) =>
        kinds.map((kind, i) => ({ explorer, kind, path: paths[explorer][i] })),
      ),
    )('$explorer $kind', ({ explorer, kind, path }) => {
      const domains = {
        cardanoscan: 'cardanoscan.io',
        cexplorer: 'cexplorer.io',
        adastat: 'adastat.net',
      };
      const host = `${network === 'preview' ? 'preview.' : ''}${domains[explorer]}`;
      expect(externalUrl(kind, 'a/b ?#', { network, explorer })).toBe(
        `https://${host}/${path}/a%2Fb%20%3F%23`,
      );
    });
    test.each(['govtoolHome', 'registerDrep', 'proposalDiscussion'] as const)(
      '%s ignores explorer',
      (kind) => {
        const path = {
          govtoolHome: '/',
          registerDrep: '/register_drep',
          proposalDiscussion: '/proposal_discussion',
        }[kind];
        for (const explorer of explorers)
          expect(externalUrl(kind, '', { network, explorer })).toBe(
            `https://${network === 'preview' ? 'preview.' : ''}gov.tools${path}`,
          );
      },
    );
    test('action URLs preserve nonzero indices and AdaStat uses hex, not padded decimal', () => {
      expect(
        externalUrl('govtoolAction', { id: hash, index: 10 }, { network }),
      ).toBe(
        `https://${network === 'preview' ? 'preview.' : ''}gov.tools/governance_actions/${hash}#10`,
      );
      expect(
        externalUrl('adastatAction', { id: hash, index: 10 }, { network }),
      ).toBe(
        `https://${network === 'preview' ? 'preview.' : ''}adastat.net/governances/${hash}0a`,
      );
      const id = bech32.encode(
        'gov_action',
        bech32.toWords(Buffer.from(`${hash}0a`, 'hex')),
        120,
      );
      expect(externalUrl('adastatAction', id, { network })).toContain(
        `/governances/${hash}0a`,
      );
      expect(
        externalUrl('govtoolAction', id, { network }).endsWith(
          `/governance_actions/${id}`,
        ),
      ).toBe(true);
    });
    for (const view of ['1694', 'govtool', 'adastat'] as const) {
      test(`${view}: ordered, single and self-page rules`, () => {
        const options = { network, view };
        const list = governanceActionLinks({ id: hash, index: 1 }, options);
        const expected = {
          '1694': ['1694.io'],
          govtool: ['1694.io', 'GovTool'],
          adastat: ['1694.io', 'AdaStat'],
        };
        expect(list.map((l) => l.destination)).toEqual(expected[view]);
        expect(list[0].href).toMatch(/^\/cardano-governance-actions\//);
        expect(list[0].external).toBe(false);
        expect(
          governanceActionLinks(
            { id: hash, index: 1 },
            { ...options, single: true },
          ),
        ).toEqual([view === '1694' ? list[0] : list[1]]);
        expect(
          governanceActionLinks(
            { id: hash, index: 1 },
            { ...options, currentActionId: `${hash}#1` },
          ).map((l) => l.destination),
        ).toEqual(view === '1694' ? [] : [list[1].destination]);
        expect(
          governanceActionLinks(
            { id: hash, index: 1 },
            { ...options, currentActionId: `${hash}#2` },
          ),
        ).toEqual(list);
        expect(
          governanceActionLinks(hash, {
            network,
            view,
            internalPageAvailable: false,
          }).map((l) => l.destination),
        ).toEqual(['GovTool', 'AdaStat']);
        expect(
          governanceActionLinks(hash, {
            network,
            view,
            internalPageAvailable: false,
            single: true,
          })[0].destination,
        ).toBe('GovTool');
        for (const explorer of explorers)
          expect(governanceActionLinks(hash, { ...options, explorer })).toEqual(
            governanceActionLinks(hash, options),
          );
      });
    }
  });
}
test('Cardanoscan default and unavailable-kind fallback use matching destination', () => {
  expect(externalUrl('transaction', hash, { network: 'preview' })).toContain(
    'preview.cardanoscan.io/transaction/',
  );
  const original =
    externalConfig.explorers.cexplorer.paths.mainnet.stakeAddress;
  try {
    externalConfig.explorers.cexplorer.paths.mainnet.stakeAddress = undefined;
    expect(
      externalUrl('stakeAddress', 'stake1x', {
        network: 'mainnet',
        explorer: 'cexplorer',
      }),
    ).toBe('https://cardanoscan.io/stakekey/stake1x');
    expect(
      externalUrl('stakeAddress', 'stake_test1x', {
        network: 'preview',
        explorer: 'cexplorer',
      }),
    ).toBe('https://preview.cexplorer.io/stake/stake_test1x');
    expect(explorerDestination('stakeAddress', 'cexplorer', 'mainnet')).toBe(
      'Cardanoscan',
    );
  } finally {
    externalConfig.explorers.cexplorer.paths.mainnet.stakeAddress = original;
  }
});
test('availability flag defaults on and invalid indices are rejected', () => {
  expect(externalConfig.internalPageAvailable).toBe(true);
  for (const index of [-1, 1.5, 65536])
    expect(() => externalUrl('adastatAction', { id: hash, index })).toThrow();
});

test('malformed governance IDs yield no links instead of crashing a reader', () => {
  expect(governanceActionLinks('gov_action1invalid')).toEqual([]);
});

test('GovTool-only handoffs are marked and the default internal view is canonical', () => {
  for (const kind of [
    'govtoolHome',
    'registerDrep',
    'proposalDiscussion',
    'vote',
  ] as const)
    expect(externalHandoff(kind, hash).govtoolOnly).toBe(true);
  expect(externalHandoff('govtoolAction', hash).govtoolOnly).toBe(false);
  const [link] = governanceActionLinks(
    { id: hash, index: 17 },
    { internalPageAvailable: true },
  );
  expect(link.destination).toBe('1694.io');
  const encoded = decodeURIComponent(link.href.split('/').at(-1)!);
  expect(bech32.fromWords(bech32.decode(encoded, 120).words)).toEqual([
    ...Buffer.from(hash, 'hex'),
    17,
  ]);
});

describe('isMainnetUrl', () => {
  test('matches every configured mainnet hostname exactly', () => {
    const hosts = [
      externalConfig.govtool.mainnet,
      ...explorers.map((name) => externalConfig.explorers[name].hosts.mainnet),
    ];
    for (const host of hosts) expect(isMainnetUrl(`${host}/x`)).toBe(true);
    for (const network of ['preview'] as const) {
      expect(isMainnetUrl(externalConfig.govtool[network])).toBe(false);
      for (const name of explorers)
        expect(
          isMainnetUrl(externalConfig.explorers[name].hosts[network]),
        ).toBe(false);
    }
  });

  test('rejects lookalikes and invalid input without throwing', () => {
    for (const url of [
      'https://notgov.tools/a',
      'https://gov.tools.example.com/a',
      'https://gov.tools@example.com/a',
      '/gov.tools/a',
      'not a URL',
    ])
      expect(isMainnetUrl(url)).toBe(false);
  });
});
