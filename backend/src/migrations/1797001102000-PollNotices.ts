import type { MigrationInterface, QueryRunner } from 'typeorm';

const stages = (list: string[]) =>
  `ALTER TABLE notification_action_receipt
  DROP CONSTRAINT notification_action_receipt_stage_check,
  ADD CONSTRAINT notification_action_receipt_stage_check
  CHECK (stage IN (${list.map((s) => `'${s}'`).join(', ')}))`;
const ACTION = ['opened', 'survey', 'final-epoch', 'final-day'];

export class PollNotices1797001102000 implements MigrationInterface {
  // A receipt for a standalone CIP-179 poll, keyed by its survey reference.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(stages([...ACTION, 'poll']));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      "DELETE FROM notification_action_receipt WHERE stage = 'poll'",
    );
    await runner.query(stages(ACTION));
  }
}
