import { describe, expect, it } from 'vitest';
import { validateCommitteeSnapshot } from '../common/committee-epoch.types';
import { committeeContext } from './committee-epoch';
import {
  coldCip129,
  committeeMemberName,
  hardcodedCommitteeSnapshot,
} from './committee-roster';
import { calculateTally } from './governance-tally';

// gov_action1a95na44…g4d2u (Cardano Budget Process Framework, epochs 616-623).
const BUDGET_FRAMEWORK_VOTES = [
  ['cc_hot1qdc65ke6jfq2q25fcn3g89tea30tvrzpptc2tw6g8cdc7pqtmus0y', 'Yes'],
  ['cc_hot1qvh20fuwhy2dnz9e6d5wmzysduaunlz5y9n8m6n2xen3pmqqvyw8v', 'No'],
  ['cc_hot1qfj0jatguuhl0cqrtd96u7asszssa3h6uhq08q0dgqzn5jgjfy0l0', 'No'],
  ['cc_hot1qf5tkz6zwcpplq3kgpt2486d8za943vmymqkdjl249qgw3s2y5r9y', 'Yes'],
  ['cc_hot1qdjx6xe6e9zk3fpzk6rakmz84n0cf8ckwjvz4e8e5j2tuscr7ckq4', 'Yes'],
  ['cc_hot1qwz0aw5583t56fvcg96ulqjhjk0xkwsuvs2rmp0xflhkh4g5e22ce', 'Yes'],
  ['cc_hot1qde96n2yfxvx2pc4xm25va9ssqezh5mxhc2n8rdjyxq8kvgwwujd9', 'Yes'],
] as const;
const action = {
  id: 'gov_action1a95na44kgedjk3k64ajpfp4p9d9jj3sgzc6tt9nmnkvgj7c9nraqq7g4d2u',
  governance_type: 'info_action',
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: 623,
};

describe('hardcoded mainnet committee roster', () => {
  it('encodes CIP-129 cold ids that match Koios committee_info', () => {
    expect(
      coldCip129(
        '7c34e0240b84029e0932f5e8d81af42a63f55de6da31f16e19b1f5b4',
        true,
      ),
    ).toBe('cc_cold1zd7rfcpypwzq98sfxt673kq67s4x8a2aumdrrutwrxcltdq9jkwn2');
    expect(
      coldCip129(
        '0af99047bc90e0d9073467548a19a85089b766e73eb807748a2ad361',
        false,
      ),
    ).toBe('cc_cold1zg90nyz8hjgwpkg8x3n4fzse4pggndmxuultspm53g4dxcgjkqykp');
  });

  it('is a valid snapshot for every covered epoch and none before 581 or off mainnet', () => {
    expect(hardcodedCommitteeSnapshot('mainnet', 580)).toBeNull();
    expect(hardcodedCommitteeSnapshot('preview', 700)).toBeNull();
    for (let epoch = 581; epoch <= 800; epoch++)
      expect(() =>
        validateCommitteeSnapshot(
          hardcodedCommitteeSnapshot('mainnet', epoch),
          'mainnet',
        ),
      ).not.toThrow();
  });

  it('counts 7 seats at epoch 623 (Atlantic Council resigned) and 7 after the 654 update', () => {
    const at = (epoch: number) =>
      committeeContext(
        hardcodedCommitteeSnapshot('mainnet', epoch),
        'mainnet',
        epoch,
      ).committeeMembers.filter((m) => m.eligible).length;
    expect(at(623)).toBe(7);
    expect(at(640)).toBe(7);
    expect(at(654)).toBe(7);
    expect(at(674)).toBe(7);
  });

  it('gives the budget framework action a full CC tally with nobody missing', () => {
    const context = {
      epoch: 623,
      parameters: { protocol_major_ver: 10 },
      ...committeeContext(
        hardcodedCommitteeSnapshot('mainnet', 623),
        'mainnet',
        623,
      ),
      drepDistribution: null,
      poolDistribution: null,
    };
    const votes = BUDGET_FRAMEWORK_VOTES.map(([voter, vote]) => ({
      voter,
      voter_role: 'constitutional_committee',
      vote_epoch: 620,
      vote,
      voting_power_lovelace: null,
    }));
    const tally = calculateTally(action, votes, context, true);
    const cc = tally.tallies.find((t) => t.body === 'committee');
    expect(cc).toMatchObject({
      membersSeated: 7,
      seatedYes: 5,
      seatedNo: 2,
      seatedAbstain: 0,
      seatedNotVoted: 0,
    });
    expect(tally.committeeNonVoters).toEqual([]);
  });

  it('names a non-voter when one seat is silent', () => {
    const context = {
      epoch: 623,
      parameters: { protocol_major_ver: 10 },
      ...committeeContext(
        hardcodedCommitteeSnapshot('mainnet', 623),
        'mainnet',
        623,
      ),
      drepDistribution: null,
      poolDistribution: null,
    };
    const votes = BUDGET_FRAMEWORK_VOTES.slice(1).map(([voter, vote]) => ({
      voter,
      voter_role: 'constitutional_committee',
      vote_epoch: 620,
      vote,
      voting_power_lovelace: null,
    }));
    const tally = calculateTally(action, votes, context, true);
    expect(tally.committeeNonVoters.map(committeeMemberName)).toEqual([
      'Ace Alliance',
    ]);
  });

  it('partitions seats from aggregate counts when individual votes are unreadable', () => {
    const context = {
      epoch: 623,
      parameters: { protocol_major_ver: 10 },
      ...committeeContext(
        hardcodedCommitteeSnapshot('mainnet', 623),
        'mainnet',
        623,
      ),
      committeeVotesUnavailable: true,
      drepDistribution: null,
      poolDistribution: null,
      aggregate: {
        drep: { votes: { yes: 0, no: 0, abstain: 0 }, lovelace: null },
        spo: { votes: { yes: 0, no: 0, abstain: 0 }, lovelace: null },
        committee: { yes: 5, no: 2, abstain: 0 },
      },
    };
    const cc = calculateTally(action, [], context, true).tallies.find(
      (t) => t.body === 'committee',
    );
    expect(cc).toMatchObject({
      membersSeated: 7,
      seatedYes: 5,
      seatedNo: 2,
      seatedNotVoted: 0,
    });
  });
});
