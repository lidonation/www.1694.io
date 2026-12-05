import {
  BadRequestException,
  Inject,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource, EntityManager } from 'typeorm';
import {
  ChainProposalReader,
  EpochVotingPower,
  GOVERNANCE_READ_OPTIONS,
  GovernanceReadOptions,
  GovernanceSourceUnavailable,
  ProposalDetail,
  ProposalSummary,
  VoteCounts,
} from './governance-read.contract';

const proposalTypes = {
  HardForkInitiation: 'hard_fork_initiation',
  NewCommittee: 'new_committee',
  NewConstitution: 'new_constitution',
  InfoAction: 'info_action',
  NoConfidence: 'no_confidence',
  ParameterChange: 'parameter_change',
  TreasuryWithdrawals: 'treasury_withdrawals',
} as const;

interface ChainProposal {
  key: string;
  tx_hash: string;
  action_index: number;
  type: string;
  description: unknown;
  deposit: string;
  return_address: string | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
  expiration: number | null;
  block_time: Date;
}

const proposalSelect = `SELECT g.id::text AS key, encode(t.hash, 'hex') AS tx_hash,
  g.index::integer AS action_index, g.type::text AS type, g.description::jsonb AS description,
  g.deposit::text AS deposit, sa.view AS return_address, g.ratified_epoch, g.enacted_epoch,
  g.dropped_epoch, g.expired_epoch, g.expiration, b.time AT TIME ZONE 'UTC' AS block_time`;
const proposalJoins = `JOIN public.block b ON b.id = t.block_id
  LEFT JOIN public.stake_address sa ON sa.id = g.return_address`;

const latestVoteCounts = `WITH latest AS (
  SELECT DISTINCT ON (v.voter_role, v.drep_voter, v.pool_voter, v.committee_voter)
    v.voter_role, v.vote
  FROM public.voting_procedure v
  JOIN public.tx t ON t.id = v.tx_id
  JOIN public.block b ON b.id = t.block_id
  WHERE v.gov_action_proposal_id = $1 AND v.invalid IS NULL
    AND num_nonnulls(v.drep_voter, v.pool_voter, v.committee_voter) = 1
  ORDER BY v.voter_role, v.drep_voter, v.pool_voter, v.committee_voter,
    b.slot_no DESC NULLS LAST, t.block_index DESC, v.index DESC, v.id DESC
)
SELECT CASE voter_role::text WHEN 'ConstitutionalCommittee' THEN 'constitutional_committee'
    WHEN 'DRep' THEN 'drep' WHEN 'SPO' THEN 'spo' END AS role,
  lower(vote::text) AS choice, count(*)::integer AS count
FROM latest GROUP BY 1, 2`;

@Injectable()
export class DbsyncGovernanceAdapter
  implements ChainProposalReader, OnModuleDestroy
{
  private connection?: Promise<DataSource>;
  private reconnectAfter = 0;
  private active = 0;
  private closing = false;

  constructor(
    @Inject(GOVERNANCE_READ_OPTIONS)
    private readonly options: GovernanceReadOptions,
  ) {}

  async search(
    query: string,
    current: ProposalSummary[],
  ): Promise<ProposalSummary[]> {
    if (query === '') {
      return this.read(async (db) => {
        const rows: ChainProposal[] = await db.query(`${proposalSelect}
          FROM public.gov_action_proposal g JOIN public.tx t ON t.id = g.tx_id
          ${proposalJoins}
          ORDER BY b.slot_no DESC NULLS LAST, t.block_index DESC, g.index DESC, g.id DESC LIMIT 20`);
        return rows.map(toSummary);
      });
    }
    if (decodeAction(query)) {
      const proposal = await this.read((db) => this.find(db, query));
      return proposal ? [toSummary(proposal)] : [];
    }
    if (!current.length) return [];
    return this.read(async (db) => {
      const rows: ChainProposal[] = await db.query(
        `${proposalSelect}
        FROM unnest($1::text[], $2::integer[]) WITH ORDINALITY AS keys(hash, action_index, ord)
        JOIN public.tx t ON t.hash = decode(keys.hash, 'hex')
        JOIN public.gov_action_proposal g ON g.tx_id = t.id AND g.index = keys.action_index
        ${proposalJoins} ORDER BY keys.ord`,
        [current.map((p) => p.txHash), current.map((p) => p.certIndex)],
      );
      return rows.map(toSummary);
    });
  }

  async detail(id: string, withVotes: boolean): Promise<ProposalDetail | null> {
    return this.read(async (db) => {
      const row = await this.find(db, id);
      if (!row) return null;
      const votes: VoteCounts = {};
      if (withVotes) {
        const counts: { role: string | null; choice: string; count: number }[] =
          await db.query(latestVoteCounts, [row.key]);
        for (const { role, choice, count } of counts) {
          if (!role || !['yes', 'no', 'abstain'].includes(choice)) {
            throw new GovernanceSourceUnavailable('database');
          }
          (votes[role] ??= {})[choice] = count;
        }
      }
      return { ...toSummary(row), metadata: null, votes };
    });
  }

  async votingPower(
    role: 'drep' | 'spo',
    id: string,
    from: number,
    to: number,
  ): Promise<EpochVotingPower[]> {
    const credential = decodeCredential(role, id);
    if (
      !credential ||
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      from < 0 ||
      to < from ||
      to - from >= 90 ||
      to > 2_147_483_647
    ) {
      throw new BadRequestException(
        'Use a typed credential and a range of 1–90 epochs',
      );
    }
    return this.read(async (db, tipEpoch) => {
      if (to >= tipEpoch) throw new GovernanceSourceUnavailable('incomplete');
      const rows: EpochVotingPower[] = await db.query(
        role === 'drep'
          ? `
        SELECT d.epoch_no AS epoch, d.amount::text AS "votingPowerLovelace"
        FROM public.drep_distr d JOIN public.drep_hash h ON h.id = d.hash_id
        WHERE d.epoch_no BETWEEN $1 AND $2 AND h.raw = $3 AND h.has_script = $4
        ORDER BY d.epoch_no LIMIT 91`
          : `
        SELECT s.epoch_no AS epoch, s.voting_power::text AS "votingPowerLovelace"
        FROM public.pool_stat s JOIN public.pool_hash h ON h.id = s.pool_hash_id
        WHERE s.epoch_no BETWEEN $1 AND $2 AND h.hash_raw = $3 AND s.voting_power IS NOT NULL
        ORDER BY s.epoch_no LIMIT 91`,
        role === 'drep'
          ? [from, to, credential.hash, credential.script]
          : [from, to, credential.hash],
      );
      if (
        new Set(rows.map((r) => r.epoch)).size !== rows.length ||
        rows.length > to - from + 1
      ) {
        throw new GovernanceSourceUnavailable('database');
      }
      return rows;
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    const db = await this.connection?.catch((): undefined => undefined);
    if (db?.isInitialized) await db.destroy();
  }

  private find(
    db: EntityManager,
    id: string,
  ): Promise<ChainProposal | undefined> {
    const action = decodeAction(id);
    if (!action) return Promise.resolve(undefined);
    return db
      .query<ChainProposal[]>(
        `${proposalSelect}
      FROM public.tx t JOIN public.gov_action_proposal g ON g.tx_id = t.id
      ${proposalJoins} WHERE t.hash = $1 AND g.index = $2`,
        [action.hash, action.index],
      )
      .then(([row]) => row);
  }

  private connect(): Promise<DataSource> {
    if (this.options.mode === 'current' || !this.options.url || this.closing) {
      throw new GovernanceSourceUnavailable('disabled');
    }
    if (Date.now() < this.reconnectAfter)
      throw new GovernanceSourceUnavailable('database');
    return (this.connection ??= new DataSource({
      type: 'postgres',
      url: this.options.url,
      applicationName: '1694-governance-read',
      poolSize: 4,
      connectTimeoutMS: 1_500,
      extra: {
        options:
          '-c statement_timeout=1500 -c idle_in_transaction_session_timeout=3000 -c default_transaction_read_only=on',
      },
      // Never forward pg errors (which can include connection or server details) to application logs.
      poolErrorHandler: () => undefined,
    })
      .initialize()
      .catch(() => {
        this.connection = undefined;
        this.reconnectAfter = Date.now() + 5_000;
        throw new GovernanceSourceUnavailable('database');
      }));
  }

  private async read<T>(
    run: (db: EntityManager, tipEpoch: number) => Promise<T>,
  ): Promise<T> {
    if (this.active >= 8) throw new GovernanceSourceUnavailable('database');
    this.active++;
    try {
      const db = await this.connect();
      return await db.transaction('REPEATABLE READ', async (manager) => {
        await manager.query('SET TRANSACTION READ ONLY');
        const [network]: { network_name: string }[] = await manager.query(
          'SELECT network_name FROM public.meta LIMIT 1',
        );
        if (network?.network_name !== 'preview')
          throw new GovernanceSourceUnavailable('network');
        const [tip]: { epoch_no: number; fresh: boolean }[] =
          await manager.query(`
          SELECT epoch_no, time BETWEEN (now() AT TIME ZONE 'UTC') - interval '10 minutes'
              AND (now() AT TIME ZONE 'UTC') + interval '1 minute' AS fresh
          FROM public.block WHERE slot_no IS NOT NULL ORDER BY id DESC LIMIT 1`);
        if (!tip?.fresh || !Number.isInteger(tip.epoch_no))
          throw new GovernanceSourceUnavailable('stale');
        return run(manager, tip.epoch_no);
      });
    } catch (error) {
      if (error instanceof GovernanceSourceUnavailable) throw error;
      throw new GovernanceSourceUnavailable('database');
    } finally {
      this.active--;
    }
  }
}

function toSummary(row: ChainProposal): ProposalSummary {
  const type = Object.hasOwn(proposalTypes, row.type)
    ? proposalTypes[row.type as keyof typeof proposalTypes]
    : undefined;
  if (
    !type ||
    !/^[0-9a-f]{64}$/.test(row.tx_hash) ||
    row.action_index < 0 ||
    row.action_index > 255
  ) {
    throw new GovernanceSourceUnavailable('database');
  }
  const id = bech32.encode(
    'gov_action',
    bech32.toWords(
      Buffer.concat([
        Buffer.from(row.tx_hash, 'hex'),
        Buffer.from([row.action_index]),
      ]),
    ),
  );
  return {
    id,
    txHash: row.tx_hash,
    certIndex: row.action_index,
    governanceType: type,
    governanceDescription: row.description,
    depositLovelace: row.deposit,
    returnStakeAddress: row.return_address,
    ratifiedEpoch: row.ratified_epoch,
    enactedEpoch: row.enacted_epoch,
    droppedEpoch: row.dropped_epoch,
    expiredEpoch: row.expired_epoch,
    expirationEpoch: row.expiration,
    blockTime: row.block_time,
    createdAt: row.block_time,
    updatedAt: row.block_time,
  };
}

function decodeBech32(value: string, prefix: string): Buffer | undefined {
  if (typeof value !== 'string') return;
  try {
    const decoded = bech32.decode(value);
    if (decoded.prefix === prefix)
      return Buffer.from(bech32.fromWords(decoded.words));
  } catch {
    return;
  }
}

function decodeAction(id: string) {
  const bytes = decodeBech32(id, 'gov_action');
  if (bytes?.length === 33)
    return { hash: bytes.subarray(0, 32), index: bytes[32] };
}

function decodeCredential(role: 'drep' | 'spo', id: string) {
  const bytes = decodeBech32(id, role === 'spo' ? 'pool' : 'drep');
  if (role === 'spo' && bytes?.length === 28)
    return { hash: bytes, script: false };
  if (
    role === 'drep' &&
    bytes?.length === 29 &&
    (bytes[0] === 0x22 || bytes[0] === 0x23)
  ) {
    return { hash: bytes.subarray(1), script: bytes[0] === 0x23 };
  }
}
