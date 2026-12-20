import { bech32 } from 'bech32';
import type { CommitteeEpochSnapshot } from '../common/committee-epoch.types';
import { hotCredentialAliases } from './committee-gateway';
import type { SnapshotNetwork } from './snapshot-network';

/**
 * Hardcoded mainnet Constitutional Committee history, used only when the
 * gateway cannot answer the committee for an epoch. Without it the tally,
 * the seat partition and "did not vote" all go blank on gateway outages.
 *
 * Sources (verified 2026-12-20): Conway genesis committee; the enacted
 * UpdateCommittee actions gov_action1g7sw0f8…yyt (enacted 581),
 * gov_action1fk4nx9z…dkv (602) and gov_action1w2w64uh…t5 (654); Koios
 * committee_info at epoch 674 (current hot keys); every CC vote in Koios
 * vote_list (hot keys per member, names from CIP-136 rationale authors).
 *
 * Cardano Atlantic Council last voted in epoch 592 and was no longer counted
 * by the ledger afterwards: treasury withdrawals proposed in 633-635 were
 * ratified with 5 Yes of 7 counted seats, which fails 2/3 with 8 seats. Its
 * seat is therefore treated as resigned from epoch 593.
 *
 * Covers epochs >= 581 (the elected committee). The interim genesis
 * committee (507-580) is not hardcoded: its hot-to-cold pairing is not
 * reconstructable from public vote data alone.
 */
export const MAINNET_ROSTER_FIRST_EPOCH = 581;
const QUORUM = { numerator: 2, denominator: 3 };

interface RosterMember {
  name: string;
  coldHex: string;
  coldScript: boolean;
  /** CIP-129 hot ids ever authorized, with the first epoch each was usable. */
  hot: Array<{ id: string; from: number }>;
  /** Inclusive seat interval and term expiry per enacted UpdateCommittee. */
  terms: Array<{ from: number; to: number; expiration: number }>;
  resignedFrom?: number;
}

const MAINNET: RosterMember[] = [
  {
    name: 'Cardano Atlantic Council',
    coldHex: '349e55f83e9af24813e6cb368df6a80d38951b2a334dfcdf26815558',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qvr7p6ms588athsgfd0uez5m9rlhwu3g9dt7wcxkjtr4hhsq6ytv2',
        from: 507,
      },
    ],
    terms: [{ from: 581, to: 653, expiration: 653 }],
    resignedFrom: 593,
  },
  {
    name: 'Eastern Cardano Council',
    coldHex: '84aebcfd3e00d0f87af918fc4b5e00135f407e379893df7e7d392c6a',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qvh20fuwhy2dnz9e6d5wmzysduaunlz5y9n8m6n2xen3pmqqvyw8v',
        from: 507,
      },
    ],
    terms: [{ from: 581, to: Infinity, expiration: 726 }],
  },
  {
    name: 'KtorZ',
    coldHex: 'dc0d6ef49590eb6880a50a00adde17596e6d76f7159572fa1ff85f2a',
    coldScript: false,
    hot: [
      {
        id: 'cc_hot1qfj0jatguuhl0cqrtd96u7asszssa3h6uhq08q0dgqzn5jgjfy0l0',
        from: 582,
      },
    ],
    terms: [{ from: 581, to: 653, expiration: 653 }],
  },
  {
    name: 'Cardano Japan Council',
    coldHex: '9cc3f387623f45dae6a68b7096b0c2e403d8601a82dc40221ead41e2',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qde96n2yfxvx2pc4xm25va9ssqezh5mxhc2n8rdjyxq8kvgwwujd9',
        from: 584,
      },
    ],
    terms: [{ from: 581, to: 653, expiration: 653 }],
  },
  {
    name: 'Tingvard',
    coldHex: '1980dbf1ad624b0cb5410359b5ab14d008561994a6c2b6c53fabec00',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qdjx6xe6e9zk3fpzk6rakmz84n0cf8ckwjvz4e8e5j2tuscr7ckq4',
        from: 582,
      },
    ],
    terms: [{ from: 581, to: Infinity, expiration: 726 }],
  },
  {
    name: 'Ace Alliance',
    coldHex: '9752e4306e5ae864441d21064f791174c8b626199b8e7a45f9e03b45',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qdc65ke6jfq2q25fcn3g89tea30tvrzpptc2tw6g8cdc7pqtmus0y',
        from: 585,
      },
    ],
    terms: [{ from: 581, to: Infinity, expiration: 726 }],
  },
  {
    name: 'CC member 13493790',
    coldHex: '13493790d9b03483a1e1e684ea4faf1ee48a58f402574e7f2246f4d4',
    coldScript: false,
    hot: [
      {
        id: 'cc_hot1qf5tkz6zwcpplq3kgpt2486d8za943vmymqkdjl249qgw3s2y5r9y',
        from: 586,
      },
    ],
    terms: [
      { from: 581, to: 653, expiration: 653 },
      { from: 654, to: Infinity, expiration: 799 },
    ],
  },
  {
    name: 'Cardano Curia',
    coldHex: '16feefc225e06f75a3c917f4aa50acffde7631ea0355721f2ac12542',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qwz0aw5583t56fvcg96ulqjhjk0xkwsuvs2rmp0xflhkh4g5e22ce',
        from: 602,
      },
    ],
    terms: [
      { from: 602, to: 653, expiration: 653 },
      { from: 654, to: Infinity, expiration: 799 },
    ],
  },
  {
    name: 'Pitkind',
    coldHex: '0af99047bc90e0d9073467548a19a85089b766e73eb807748a2ad361',
    coldScript: false,
    hot: [
      {
        id: 'cc_hot1q2ccqmm64956nc65aw65gcn9354c3ldlfqp03qh2v2y5ueqhzw8g4',
        from: 654,
      },
    ],
    terms: [{ from: 654, to: Infinity, expiration: 799 }],
  },
  {
    name: 'CC member 7c34e024',
    coldHex: '7c34e0240b84029e0932f5e8d81af42a63f55de6da31f16e19b1f5b4',
    coldScript: true,
    hot: [
      {
        id: 'cc_hot1qgsl88anw66s9yg9hqzux6yujm3wwgcd8mjdt92pp7qn7nqcsc3nq',
        from: 654,
      },
    ],
    terms: [{ from: 654, to: Infinity, expiration: 799 }],
  },
];

/** CIP-129 cold id: header 0x12 for a key hash, 0x13 for a script hash. */
export function coldCip129(hex: string, script: boolean): string {
  const bytes = Buffer.concat([
    Buffer.from([script ? 0x13 : 0x12]),
    Buffer.from(hex, 'hex'),
  ]);
  return bech32.encode('cc_cold', bech32.toWords(bytes), 128);
}

const NAMES = new Map<string, string>(
  MAINNET.flatMap((m) => [
    [coldCip129(m.coldHex, m.coldScript), m.name],
    [m.coldHex, m.name],
  ]),
);

/** A display name for a mainnet committee cold credential, or null. */
export function committeeMemberName(cold: string): string | null {
  return NAMES.get(cold) ?? null;
}

/** The hardcoded committee at an epoch, or null outside the covered range. */
export function hardcodedCommitteeSnapshot(
  network: SnapshotNetwork,
  epoch: number,
): CommitteeEpochSnapshot | null {
  if (network !== 'mainnet' || epoch < MAINNET_ROSTER_FIRST_EPOCH) return null;
  const members = MAINNET.flatMap((m) => {
    const term = m.terms.find((t) => epoch >= t.from && epoch <= t.to);
    if (!term) return [];
    const usable = m.hot.filter((h) => h.from <= epoch);
    const current = usable.at(-1)?.id ?? null;
    return [
      {
        coldCredential: coldCip129(m.coldHex, m.coldScript),
        hotCredential: current ? hotCredentialAliases(current)[0] : null,
        voterAliases: [
          ...new Set(usable.flatMap((h) => hotCredentialAliases(h.id))),
        ].sort(),
        expirationEpoch: term.expiration,
        resigned: m.resignedFrom !== undefined && epoch >= m.resignedFrom,
      },
    ];
  });
  return {
    network,
    epochNo: epoch,
    source: 'hardcoded:mainnet-committee-roster',
    complete: true,
    expectedMemberCount: members.length,
    confidence: 'normal',
    thresholdNumerator: QUORUM.numerator,
    thresholdDenominator: QUORUM.denominator,
    members,
  };
}
