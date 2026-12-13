import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * CIP-179 surveys are read from the gateway and the chain; the app keeps no
 * survey index, published definition, pending batch or reviewer pin.
 */
export class DropPollState1797000500000 implements MigrationInterface {
  name = 'DropPollState1797000500000';

  async up(r: QueryRunner) {
    await r.query(`
      DROP TABLE IF EXISTS
        voting_center_survey_definition, voting_center_survey_batch, voting_center_survey_pin,
        cip179_action_links, cip179_cancellations, cip179_responses, cip179_questions,
        cip179_surveys, cip179_payloads, cip179_index_state
      CASCADE
    `);
  }

  async down(): Promise<void> {
    throw new Error(
      'Poll state now lives on chain; restoring the dropped tables would serve stale data',
    );
  }
}
