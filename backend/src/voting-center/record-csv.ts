import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import type { CsvRows, ExportFile, ExportNote } from './record-csv.contract';
import { IPFS_ANCHOR_URI } from './delegator-signal-metadata';

type Cell = string | boolean | number | bigint | Date | null;

function noteCells(note: ExportNote) {
  if (note.kind === 'none')
    return { note: 'none', note_uri: null, note_hidden_by_1694io: null };
  return {
    note: note.kind,
    note_uri:
      !note.hidden && note.uri && IPFS_ANCHOR_URI.test(note.uri)
        ? note.uri
        : null,
    note_hidden_by_1694io: note.hidden,
  };
}

type NoteCells = ReturnType<typeof noteCells>;
type FlatRow<K extends keyof CsvRows> = CsvRows[K] extends { note: ExportNote }
  ? Omit<CsvRows[K], 'note'> & NoteCells
  : CsvRows[K];
const noteColumns = ['note', 'note_uri', 'note_hidden_by_1694io'] as const;
const columns = {
  answers: [
    'action_id',
    'action_title',
    'action_type',
    'survey',
    'survey_source',
    'answer',
    'answered_at',
    'answered_epoch',
    'response_tx',
    'latest',
    'counted',
    'excluded_reason',
    'drep_id_when_answered',
    ...noteColumns,
  ],
  votes: [
    'drep_id',
    'drep_name',
    'action_id',
    'action_title',
    'action_type',
    'vote',
    'voted_at',
    'voted_epoch',
    'vote_tx',
    'latest',
    'rationale_uri',
    'rationale_hash',
    'rationale_checked',
    'your_answer',
    'match',
  ],
  survey: [
    'survey',
    'action_id',
    'response_tx',
    'position',
    'slot',
    'time',
    'epoch',
    'role',
    'credential',
    'credential_type',
    'proof',
    'answer',
    'latest',
    'counted',
    'excluded_reason',
    'stake_lovelace',
    'stake_epoch',
    'delegated_to',
    ...noteColumns,
  ],
} as const satisfies { [K in keyof CsvRows]: readonly (keyof FlatRow<K>)[] };

export function csvFilename(file: ExportFile, date: Date): string {
  const day = date.toISOString().slice(0, 10);
  switch (file.kind) {
    case 'answers':
      return `1694io-my-answers-${day}.csv`;
    case 'votes': {
      const id = DRep.from_bech32(file.drep).to_bech32(true);
      if (id !== file.drep)
        throw new TypeError('Expected canonical CIP-129 DRep ID');
      return `1694io-drep-votes-${id}-${day}.csv`;
    }
    case 'survey':
    case 'surveyResponses':
    case 'surveyTally':
      if (
        !/^[0-9a-f]{64}$/.test(file.tx) ||
        !Number.isSafeInteger(file.index) ||
        file.index < 0
      )
        throw new TypeError('Invalid survey reference');
      return `1694io-survey-${file.tx}-${file.index}-${file.kind === 'surveyTally' ? 'tally' : 'responses'}-${day}.csv`;
  }
}

function csvCell(value: Cell): string {
  if (value === null) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'string') return String(value);
  // Also cover prefixes a spreadsheet may ignore before interpreting a formula.
  const safe = /^[\t\r]|^\s*[=+\-@＝＋－＠]/u.test(value) ? `'${value}` : value;
  return /[,"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csvLine(cells: readonly Cell[]): string {
  return `${cells.map(csvCell).join(',')}\r\n`;
}

/** Serialize an already scoped, ordered snapshot without accumulating the file in memory. */
export async function* recordCsv<K extends keyof CsvRows>(
  kind: K,
  rows: Iterable<CsvRows[NoInfer<K>]> | AsyncIterable<CsvRows[NoInfer<K>]>,
): AsyncGenerator<string> {
  const header: readonly string[] = columns[kind];
  yield `${header.join(',')}\r\n`;
  for await (const row of rows) {
    const values: Readonly<Record<string, Cell>> =
      'note' in row ? { ...row, ...noteCells(row.note) } : { ...row };
    yield csvLine(header.map((name) => values[name] ?? null));
  }
}
