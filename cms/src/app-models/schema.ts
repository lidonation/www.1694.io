export interface AppTable { key: string[]; columns: Record<string, string> }

const query = `
  SELECT c.relname AS "table", a.attname AS "column",
         CASE WHEN t.typtype = 'e' THEN 'enum' ELSE t.typname END AS "type",
         array_position(i.indkey::int2[], a.attnum) AS "keyPosition"
    FROM pg_class c
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    JOIN pg_type t ON t.oid = a.atttypid
    LEFT JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
   ORDER BY c.relname COLLATE "C", a.attnum`;

interface Row { table: string; column: string; type: string; keyPosition: number | null }

/** The shape of every app table, in the form committed as schema.json. */
export async function readSchema(run: (text: string) => Promise<Row[]>): Promise<Record<string, AppTable>> {
  const tables: Record<string, AppTable & { positions: [number, string][] }> = {};
  for (const { table, column, type, keyPosition } of await run(query)) {
    const entry = tables[table] ??= { key: [], columns: {}, positions: [] };
    entry.columns[column] = type;
    if (keyPosition !== null) entry.positions.push([keyPosition, column]);
  }
  return Object.fromEntries(Object.entries(tables).map(([name, { columns, positions }]) =>
    [name, { key: positions.sort(([a], [b]) => a - b).map(([, column]) => column), columns }]));
}
