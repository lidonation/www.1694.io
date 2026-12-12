import type { MigrationInterface, QueryRunner } from 'typeorm';
export class VoterChainHistory1796050000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE voter_chain_history (
      network text NOT NULL CHECK(network IN ('preview','mainnet')),
      stake_address text NOT NULL, block_hash text NOT NULL CHECK(block_hash ~ '^[a-f0-9]{64}$'),
      through_slot bigint NOT NULL CHECK(through_slot>=0), current_key text,
      certificate_count integer NOT NULL CHECK(certificate_count BETWEEN 0 AND 10000),
      checked_at timestamptz NOT NULL DEFAULT clock_timestamp(), complete boolean NOT NULL CHECK(complete),
      PRIMARY KEY(network,stake_address)
    )`);
    await runner.query(`CREATE TABLE voter_chain_certificate (
      network text NOT NULL,stake_address text NOT NULL,
      tx_hash text NOT NULL CHECK(tx_hash ~ '^[a-f0-9]{64}$'), cert_index integer NOT NULL CHECK(cert_index>=0),
      tx_index integer NOT NULL CHECK(tx_index>=0), slot bigint NOT NULL CHECK(slot>=0), epoch integer NOT NULL CHECK(epoch>=0),
      timestamp timestamptz NOT NULL,event_type text NOT NULL CHECK(event_type IN ('delegation','deregistration')),
      drep_id text,chain_id text CHECK(chain_id ~ '^[a-f0-9]{56}$'),
      CHECK((event_type='delegation' AND drep_id IS NOT NULL) OR
        (event_type='deregistration' AND drep_id IS NULL AND chain_id IS NULL)),
      PRIMARY KEY(network,tx_hash,cert_index),
      FOREIGN KEY(network,stake_address) REFERENCES voter_chain_history(network,stake_address) ON DELETE CASCADE
    )`);
    await runner.query(
      `CREATE INDEX voter_chain_certificate_address ON voter_chain_certificate(network,stake_address,slot,tx_index,cert_index)`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE voter_chain_certificate');
    await runner.query('DROP TABLE voter_chain_history');
  }
}
