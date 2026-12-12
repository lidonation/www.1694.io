'use client';

import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import type {
  SigningActions,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';

const expiresAt = '2099-01-01T00:00:00.000Z';
const transactions = ['1', '2'].map((digit): SigningTransaction => {
  const txHash = digit.repeat(64);
  const name = `fixture-${digit}.json`;
  return {
    txHash,
    expiresAt,
    feeLovelace: '200000',
    state: 'awaiting_signature',
    votes: [
      {
        action: `${txHash}#0`,
        choice: digit === '1' ? 'yes' : 'no',
        title: `Sample proposal ${digit}`,
      },
    ],
    file: {
      name,
      envelope: {
        type: 'Tx ConwayEra',
        description: 'UI fixture, not a transaction',
        cborHex: '',
      },
    },
    commands: {
      sign: `cardano-signer sign --data-hex ${txHash} --secret-key cold.skey --json`,
      txid: `cardano-cli conway transaction txid --tx-file ${name}`,
      witness: `cardano-cli conway transaction witness --tx-body-file ${name} --signing-key-file cold.skey --out-file fixture-${digit}.witness`,
    },
  };
});
const actions: SigningActions = {
  verify: async () => {},
  send: async () => {},
};

export default function RoleSigningFixture() {
  return (
    <RoleSigning
      load={{ state: 'loaded', batch: { id: 'fixture', transactions } }}
      actions={actions}
    />
  );
}
