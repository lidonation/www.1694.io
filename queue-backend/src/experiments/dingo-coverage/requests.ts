import type { BlockfrostService } from '../../blockfrost/blockfrost.service';

/** Synthetic Blockfrost-shaped examples; NOT Dingo recordings or compatibility evidence. */
const amount = '9007199254740993';
const epoch = { epoch: 1500, start_time: 1796337600, end_time: 1796423999 };
const metadata = {
  url: 'https://metadata.invalid/action.json',
  hash: 'a'.repeat(64),
  json_metadata: { title: 'Synthetic action' },
};
export const REQUESTS: {
  method: keyof BlockfrostService;
  args: (string | number)[];
  path: string;
  response: unknown;
}[] = [
  {
    method: 'getLatestBlock',
    args: [],
    path: '/blocks/latest',
    response: {
      hash: 'a'.repeat(64),
      epoch: 1500,
      slot: 130000000,
      time: 1796373000,
    },
  },
  {
    method: 'getLatestEpoch',
    args: [],
    path: '/epochs/latest',
    response: epoch,
  },
  {
    method: 'getEpoch',
    args: [1499],
    path: '/epochs/1499',
    response: { ...epoch, epoch: 1499 },
  },
  {
    method: 'getBlock',
    args: ['block'],
    path: '/blocks/block',
    response: { epoch: 1499, hash: 'block', slot: 129900000 },
  },
  {
    method: 'getEpochParameters',
    args: [],
    path: '/epochs/latest/parameters',
    response: {
      epoch: 1500,
      min_fee_a: 44,
      min_fee_b: 155381,
      dvt_motion_no_confidence: 0.67,
    },
  },
  {
    method: 'getStakeAddressInfo',
    args: ['stake_test1'],
    path: '/accounts/stake_test1',
    response: {
      stake_address: 'stake_test1',
      active: true,
      controlled_amount: amount,
      drep_id: 'drep1',
    },
  },
  {
    method: 'getAddressesRelatedToStakeAddress',
    args: ['stake_test1'],
    path: '/accounts/stake_test1/addresses',
    response: [{ address: 'addr_test1' }],
  },
  {
    method: 'getAddressUtxos',
    args: ['addr_test1'],
    path: '/addresses/addr_test1/utxos',
    response: [
      {
        address: 'addr_test1',
        tx_hash: 'b'.repeat(64),
        output_index: 0,
        amount: [{ unit: 'lovelace', quantity: amount }],
        block: 'a'.repeat(64),
        data_hash: null,
        inline_datum: null,
        reference_script_hash: null,
      },
    ],
  },
  {
    method: 'getAllDReps',
    args: [],
    path: '/governance/dreps',
    response: [{ drep_id: 'drep1', hex: 'c'.repeat(56) }],
  },
  {
    method: 'getAllDRepsWithPagination',
    args: [2, 50, 'desc'],
    path: '/governance/dreps?page=2&count=50&order=desc',
    response: [],
  },
  {
    method: 'getDRepInfo',
    args: ['drep1'],
    path: '/governance/dreps/drep1',
    response: {
      drep_id: 'drep1',
      hex: 'c'.repeat(56),
      amount,
      active: true,
      retired: false,
      expired: false,
      last_active_epoch: 1499,
      active_epoch: 1498,
      has_script: false,
    },
  },
  {
    method: 'getDRepMetadata',
    args: ['drep1'],
    path: '/governance/dreps/drep1/metadata',
    response: metadata,
  },
  {
    method: 'getDRepDelegators',
    args: ['drep1', 2, 50, 'desc'],
    path: '/governance/dreps/drep1/delegators?page=2&count=50&order=desc',
    response: [{ address: 'stake_test1', amount }],
  },
  {
    method: 'getDRepVotes',
    args: ['drep1', 2, 50, 'desc'],
    path: '/governance/dreps/drep1/votes?page=2&count=50&order=desc',
    response: [{ tx_hash: 'b'.repeat(64), cert_index: 0, vote: 'yes' }],
  },
  {
    method: 'getAllProposals',
    args: [2, 50, 'desc'],
    path: '/governance/proposals?page=2&count=50&order=desc',
    response: [{ tx_hash: 'b'.repeat(64), cert_index: 0 }],
  },
  {
    method: 'getProposal',
    args: ['tx', 3],
    path: '/governance/proposals/tx/3',
    response: {
      id: 'gov_action1synthetic',
      tx_hash: 'tx',
      cert_index: 3,
      governance_type: 'info_action',
      governance_description: {},
      deposit: amount,
      return_address: 'stake_test1',
      ratified_epoch: null,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: null,
      expiration: 1506,
    },
  },
  {
    method: 'getProposalWithdrawals',
    args: ['tx', 3, 2],
    path: '/governance/proposals/tx/3/withdrawals?page=2&count=100&order=asc',
    response: [{ stake_address: 'stake_test1', amount }],
  },
  {
    method: 'getProposalMetadata',
    args: ['tx', 3],
    path: '/governance/proposals/tx/3/metadata',
    response: metadata,
  },
  {
    method: 'getProposalVotes',
    args: ['tx', 3, 2, 50, 'desc'],
    path: '/governance/proposals/tx/3/votes?page=2&count=50&order=desc',
    response: [
      {
        tx_hash: 'b'.repeat(64),
        voter_role: 'drep',
        voter: 'drep1',
        vote: 'yes',
      },
    ],
  },
  {
    method: 'getPoolMetadata',
    args: ['pool1'],
    path: '/pools/pool1/metadata',
    response: { name: 'Synthetic pool', ticker: 'TEST' },
  },
  {
    method: 'getTransaction',
    args: ['tx'],
    path: '/txs/tx',
    response: {
      hash: 'tx',
      block: 'a'.repeat(64),
      block_height: 1,
      block_time: 1796373000,
      slot: 130000000,
    },
  },
  {
    method: 'getTransactionCbor',
    args: ['tx'],
    path: '/txs/tx/cbor',
    response: { cbor: 'a100' },
  },
  {
    method: 'getTransactionsByMetadataLabel',
    args: ['1694', 2, 50],
    path: '/metadata/txs/labels/1694?page=2&count=50&order=desc',
    response: [{ tx_hash: 'a'.repeat(64), json_metadata: { nonce: 'n' } }],
  },
  {
    method: 'getScriptInfo',
    args: ['script'],
    path: '/scripts/script',
    response: {
      script_hash: 'script',
      type: 'timelock',
      serialised_size: null,
    },
  },
  {
    method: 'getScriptCbor',
    args: ['script'],
    path: '/scripts/script/cbor',
    response: { cbor: '8200' },
  },
];
