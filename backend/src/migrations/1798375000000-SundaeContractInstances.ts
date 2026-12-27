import type { MigrationInterface, QueryRunner } from 'typeorm';

const instances = {
  '2025-cardano-budget':
    '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619',
  'cardano-budget-2026':
    '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e',
};

export class SundaeContractInstances1798375000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await this.rewrite(
      runner,
      `CASE WHEN contract #>> '{source,url}' = 'https://treasury.sundae.fi/'
         THEN contract || jsonb_build_object('instance', $2::text) ELSE contract END`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await this.rewrite(
      runner,
      `CASE WHEN contract->>'instance' = $2::text THEN contract - 'instance' ELSE contract END`,
    );
  }

  private async rewrite(runner: QueryRunner, contract: string): Promise<void> {
    // Serialize with the editorial catalogue importer.
    await runner.query('SELECT pg_advisory_xact_lock(1694, 369)');
    for (const [slug, instance] of Object.entries(instances))
      await runner.query(
        `UPDATE funding_cycles SET record = jsonb_set(record, '{proposalList,rows}',
           (SELECT jsonb_agg(CASE WHEN jsonb_typeof(proposal #> '{detail,contracts}') = 'array'
              THEN jsonb_set(proposal, '{detail,contracts}', COALESCE(
                (SELECT jsonb_agg(${contract} ORDER BY m)
                 FROM jsonb_array_elements(proposal #> '{detail,contracts}') WITH ORDINALITY AS contracts(contract, m)),
                '[]'::jsonb))
              ELSE proposal END ORDER BY n)
            FROM jsonb_array_elements(record #> '{proposalList,rows}') WITH ORDINALITY AS proposals(proposal, n)))
         WHERE group_slug = 'intersect' AND slug = $1
           AND jsonb_path_exists(record, '$.proposalList.rows[*].detail.contracts[*]')`,
        [slug, instance],
      );
  }
}
