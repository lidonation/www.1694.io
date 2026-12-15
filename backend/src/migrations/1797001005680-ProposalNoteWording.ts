import type { MigrationInterface, QueryRunner } from 'typeorm';

const legacy =
  'The link from this governance action to the contract(s) was matched by project code and title by the researcher; neither source states it as a field.';
const corrected =
  '1694.io matched this governance action to the contract(s) using the project code and title; neither source explicitly links them.';

type Note = { note?: string };
type ProposalRow = {
  paid?: Note;
  statusEvidence?: Note;
  detail?: { adaParts?: Note; contracts?: Note[] };
};

export class ProposalNoteWording1797001005680 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await this.replaceNotes(runner, legacy, corrected);
  }

  async down(runner: QueryRunner): Promise<void> {
    await this.replaceNotes(runner, corrected, legacy);
  }

  private async replaceNotes(
    runner: QueryRunner,
    from: string,
    to: string,
  ): Promise<void> {
    // Serialize with the editorial catalogue importer.
    await runner.query('SELECT pg_advisory_xact_lock(1694, 369)');
    const cycles = (await runner.query(
      `SELECT slug, record #> '{proposalList,rows}' AS rows
       FROM funding_cycles
       WHERE group_slug = 'intersect' AND slug IN ('2025-cardano-budget', 'cardano-budget-2026')
         AND jsonb_typeof(record #> '{proposalList,rows}') = 'array'
       FOR UPDATE`,
    )) as { slug: string; rows: (ProposalRow | null)[] }[];
    for (const { slug, rows } of cycles) {
      const params: (string | string[])[] = [slug];
      let record = 'record';
      rows.forEach((row, index) => {
        if (!row) return;
        const add = (field: Note | undefined, ...path: string[]) => {
          if (typeof field?.note !== 'string' || !field.note.includes(from))
            return;
          const pathParam = params.push([
            'proposalList',
            'rows',
            String(index),
            ...path,
            'note',
          ]);
          const noteParam = params.push(field.note.replace(from, to));
          record = `jsonb_set(${record}, $${pathParam}::text[], to_jsonb($${noteParam}::text), false)`;
        };
        add(row.paid, 'paid');
        add(row.statusEvidence, 'statusEvidence');
        add(row.detail?.adaParts, 'detail', 'adaParts');
        if (Array.isArray(row.detail?.contracts))
          row.detail.contracts.forEach((contract, contractIndex) =>
            add(contract, 'detail', 'contracts', String(contractIndex)),
          );
      });
      if (params.length > 1)
        await runner.query(
          `UPDATE funding_cycles SET record = ${record}
           WHERE group_slug = 'intersect' AND slug = $1`,
          params,
        );
    }
  }
}
