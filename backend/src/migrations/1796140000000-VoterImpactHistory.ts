import type { MigrationInterface, QueryRunner } from 'typeorm';
export class VoterImpactHistory1796140000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE voter_impact_history (
      network text NOT NULL CHECK(network IN ('preview','mainnet')), stake_address text NOT NULL,
      snapshot jsonb NOT NULL, current_key text, vote_count integer NOT NULL CHECK(vote_count BETWEEN 0 AND 100000),
      checked_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(network,stake_address))`);
    await runner.query(`CREATE TABLE voter_impact_vote (
      network text NOT NULL,stake_address text NOT NULL, tx_hash text NOT NULL CHECK(tx_hash ~ '^[a-f0-9]{64}$'),
      vote_index integer NOT NULL CHECK(vote_index>=0), action text NOT NULL,drep_id text NOT NULL,chain_id text NOT NULL,
      tx_index integer NOT NULL,slot bigint NOT NULL,epoch integer NOT NULL,timestamp timestamptz NOT NULL,
      vote text NOT NULL CHECK(vote IN ('yes','no','abstain')),
      PRIMARY KEY(network,stake_address,tx_hash,vote_index),
      FOREIGN KEY(network,stake_address) REFERENCES voter_impact_history(network,stake_address) ON DELETE CASCADE)`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE voter_impact_vote');
    await runner.query('DROP TABLE voter_impact_history');
  }
}
