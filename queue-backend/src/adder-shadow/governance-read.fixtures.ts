import { bech32 } from 'bech32';
import { hash } from './adder-shadow.fixtures';
import type { BlockRef, GovernanceTx } from './adder-events';
import { parseExactJson, toChainEvent } from './adder-events';

export const readFixture = {
  start: { number: 100, slot: 100, hash: hash('read-start') },
  first: { number: 101, slot: 200, hash: hash('read-first') },
  second: { number: 102, slot: 300, hash: hash('read-second') },
  stake: 'ab'.repeat(28),
  key: bech32.encode(
    'drep',
    bech32.toWords(Buffer.from('cd'.repeat(28), 'hex')),
  ),
  voter: bech32.encode(
    'drep',
    bech32.toWords(Buffer.from('22' + 'cd'.repeat(28), 'hex')),
  ),
  script: bech32.encode(
    'drep_script',
    bech32.toWords(Buffer.from('cd'.repeat(28), 'hex')),
  ),
  action: hash('read-action'),
  amount: '18446744073709551615',
};

/** Adder v0.47 schema; synthetic, not a claim about observed Preview records. */
export function governanceFixture(
  block: BlockRef,
  second = false,
): GovernanceTx {
  const f = readFixture;
  const drepVoter = second ? f.key : f.voter;
  const raw = JSON.stringify({
    type: 'input.governance',
    context: {
      networkMagic: 2,
      slotNumber: block.slot,
      blockNumber: block.number,
      transactionIdx: 0,
      transactionHash: second ? hash('read-next') : f.action,
    },
    payload: {
      blockHash: block.hash,
      proposalProcedures: second
        ? []
        : [0, 1].map((index) => ({
            index,
            deposit: '@amount',
            rewardAccount: 'stake_test1fixture',
            actionType: 'NewConstitution',
            actionData: {
              newConstitution:
                index === 1
                  ? {
                      prevActionId: {
                        transactionId: f.action,
                        govActionIdx: 0,
                      },
                    }
                  : {},
            },
            anchor: {
              url: 'ipfs://proposal',
              dataHash: hash('proposal-anchor'),
            },
          })),
      votingProcedures: [0, 1].flatMap((govActionIndex) =>
        ['DRep', 'SPO', 'CCHot'].map((voterType) => ({
          voterType,
          voterHash: 'cd'.repeat(28),
          voterId: voterType === 'DRep' ? drepVoter : `${voterType}1test`,
          govActionTxId: f.action,
          govActionIndex,
          vote: second ? 'No' : 'Yes',
          anchor: { url: 'ipfs://vote', dataHash: hash('vote-anchor') },
        })),
      ),
      drepCertificates: second
        ? [
            {
              certificateType: 'Deregistration',
              drepHash: 'cd'.repeat(28),
              drepId: f.key,
              deposit: '@amount',
            },
          ]
        : [
            {
              certificateType: 'Registration',
              drepHash: 'cd'.repeat(28),
              drepId: f.key,
              deposit: '@amount',
              anchor: { url: 'ipfs://drep', dataHash: hash('drep-anchor') },
            },
            {
              certificateType: 'Update',
              drepHash: 'cd'.repeat(28),
              drepId: f.key,
              anchor: {
                url: 'ipfs://updated',
                dataHash: hash('update-anchor'),
              },
            },
            {
              certificateType: 'Registration',
              drepHash: 'cd'.repeat(28),
              drepId: f.script,
              deposit: '@amount',
            },
          ],
      voteDelegationCertificates: [
        {
          certificateType: second
            ? 'StakeVoteRegistrationDelegation'
            : 'VoteDelegation',
          stakeCredential: f.stake,
          drepType: second ? 'ScriptHash' : 'KeyHash',
          drepHash: 'cd'.repeat(28),
          drepId: second ? f.script : f.key,
          deposit: second ? '@amount' : 0,
          poolKeyHash: second ? 'ef'.repeat(28) : undefined,
        },
      ],
      committeeCertificates: [
        {
          certificateType: second ? 'ResignCold' : 'AuthHot',
          coldCredential: 'ef'.repeat(28),
          hotCredential: second ? undefined : '12'.repeat(28),
          anchor: {
            url: second ? 'ipfs://resign' : '',
            dataHash: second ? hash('resign') : '',
          },
        },
      ],
    },
  }).replaceAll('"@amount"', f.amount);
  const event = toChainEvent(parseExactJson(raw));
  if (event?.kind !== 'governance')
    throw new Error('fixture is not governance');
  return event.tx;
}

export const identityVectors = () =>
  Array.from({ length: 24 }, (_, i) => {
    const h = hash(`identity-${i}`).slice(0, 56);
    return [
      ['drep', h, 'KeyHash'],
      ['drep_script', h, 'ScriptHash'],
      ['drep', '22' + h, 'KeyHash'],
      ['drep', '23' + h, 'ScriptHash'],
      ['drep', '33' + h, 'ScriptHash'],
    ].map(([prefix, bytes, kind]) => ({
      id: bech32.encode(prefix, bech32.toWords(Buffer.from(bytes, 'hex'))),
      hash: h,
      key: `${kind}:${h}`,
    }));
  }).flat();
