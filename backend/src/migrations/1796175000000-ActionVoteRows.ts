import { MigrationInterface, QueryRunner } from 'typeorm';

export class ActionVoteRows1796175000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE proposal_vote_history (
      proposal_id text NOT NULL, voter text NOT NULL, voter_role text NOT NULL,
      tx_hash text NOT NULL, cert_index integer NOT NULL, vote text NOT NULL,
      vote_epoch integer, block_slot bigint NOT NULL, tx_index integer NOT NULL,
      PRIMARY KEY (proposal_id,voter,voter_role,tx_hash,cert_index)
    )`);
    await q.query(`INSERT INTO proposal_vote_history
      SELECT proposal_id,voter,voter_role,tx_hash,cert_index,vote,vote_epoch,block_slot,tx_index
      FROM proposal_votes WHERE block_slot IS NOT NULL AND tx_index IS NOT NULL`);
    await q.query(`CREATE INDEX idx_vote_history_order ON proposal_vote_history
      (proposal_id,voter,voter_role,block_slot DESC,tx_index DESC)`);
    await q.query(`CREATE TABLE governance_pool_metadata (
      pool_id text PRIMARY KEY, name text, ticker text, fetched_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q.query(`CREATE TABLE committee_member_names (
      network text NOT NULL CHECK (network IN ('preview','mainnet')), cold_credential text NOT NULL,
      start_epoch integer NOT NULL CHECK(start_epoch>=0), end_epoch integer NOT NULL,
      name text NOT NULL CHECK(length(trim(name))>0), source text NOT NULL CHECK(length(trim(source))>0),
      CHECK(end_epoch>=start_epoch), PRIMARY KEY(network,cold_credential,start_epoch)
    )`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE committee_member_names');
    await q.query('DROP TABLE governance_pool_metadata');
    await q.query('DROP TABLE proposal_vote_history');
  }
}
