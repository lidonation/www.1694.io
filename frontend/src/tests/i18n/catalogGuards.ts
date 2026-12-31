import { execFileSync } from 'node:child_process';
import {
  parse,
  TYPE,
  type MessageFormatElement,
} from '@formatjs/icu-messageformat-parser';

export function catalogLeaves(
  value: object,
  prefix = '',
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof child === 'string'
        ? [[path, child]]
        : Object.entries(catalogLeaves(child, path));
    }),
  );
}

export function icuArguments(message: string): string[] {
  const names = new Set<string>();
  function visit(elements: MessageFormatElement[]) {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound)
        continue;
      names.add(
        `${element.type === TYPE.tag ? 'tag' : 'arg'}:${element.value}`,
      );
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options))
          visit(option.value);
      if (element.type === TYPE.tag) visit(element.children);
    }
  }
  visit(parse(message));
  return [...names].sort();
}

const invariantValues = new Set([
  'DRep',
  'DAO',
  'DAOs',
  'DReps',
  'GovTool',
  'AdaStat',
  'Cardanoscan',
  'Catalyst Explorer',
  'Cexplorer',
  'GitHub',
  'X',
  'Cardano Forum',
  'Lido Nation',
  'CIP-1694',
  'API',
  '1694.io API',
  'CIP-179',
  'UTC',
  'ada',
  '1694.io',
  'Mainnet',
  'Preview',
  'Preprod',
  '{type} · {size} MB',
  '{count} / 255',
  // Published funding step names stay as their groups name them (#536).
  'Round 1',
  'Round 2',
]);
export function invariantMessage(message: string): boolean {
  if (invariantValues.has(message)) return true;
  return (
    message.trim().length > 0 &&
    parse(message).every(
      (element) =>
        element.type === TYPE.argument ||
        element.type === TYPE.number ||
        (element.type === TYPE.literal &&
          /^[\s“”‘’"'«»„「」『』‹›:·…—–()[\],./!?%\-]*$/.test(element.value)),
    )
  );
}
export function englishCopies(
  source: Record<string, string>,
  translated: Record<string, string>,
): string[] {
  return Object.keys(source)
    .filter(
      (key) =>
        source[key] === translated[key] && !invariantMessage(source[key]),
    )
    .sort();
}
export type GlossaryEntry = {
  source: string;
  target: string;
  explanation: string;
};

// RFC 4180 fields: Weblate glossaries may contain commas, newlines and doubled quotes.
export function parseGlossary(csv: string): GlossaryEntry[] {
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
    } else if (char === ',') {
      row.push(field);
      field = '';
      closed = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && csv[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      closed = false;
    } else if (char === '"' && field === '' && !closed) quoted = true;
    else {
      if (closed || char === '"') throw new Error('Malformed CSV field');
      field += char;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (row.length || field || closed) {
    row.push(field);
    rows.push(row);
  }
  const header = rows.shift();
  if (
    JSON.stringify(header) !==
    JSON.stringify(['source', 'target', 'explanation'])
  )
    throw new Error('Expected source,target,explanation');
  const sources = new Set<string>();
  return rows.map((cells) => {
    if (cells.length !== 3 || cells.some((cell) => !cell.trim()))
      throw new Error('Expected three nonempty glossary fields');
    const [source, target, explanation] = cells;
    if (sources.has(source))
      throw new Error(`Duplicate glossary source: ${source}`);
    sources.add(source);
    return { source, target, explanation };
  });
}
export function glossaryDrift(
  source: Record<string, string>,
  translated: Record<string, string>,
  glossary: GlossaryEntry[],
): string[] {
  const targets = new Map(
    glossary.map(({ source, target }) => [source, target]),
  );
  return Object.keys(source)
    .filter(
      (key) =>
        targets.has(source[key]) &&
        translated[key] !== targets.get(source[key]),
    )
    .sort();
}
export function baselineChanges(
  actual: string[],
  baseline: string[],
  previous: string[],
) {
  return {
    untracked: actual.filter((key) => !baseline.includes(key)),
    stale: baseline.filter((key) => !actual.includes(key)),
    added: baseline.filter((key) => !previous.includes(key)),
  };
}

export function catalogBaseRef(
  env: Record<string, string | undefined> = process.env,
): string {
  const before = env.CI_COMMIT_BEFORE_SHA;
  const branch = env.CI_COMMIT_BRANCH;
  // Without a previous push SHA, a canonical branch compares against its
  // first parent instead of comparing against its own remote tip.
  const fallback =
    branch && (branch === 'dev' || branch === env.CI_DEFAULT_BRANCH)
      ? 'HEAD^1'
      : 'origin/dev';
  return (
    env.CATALOG_BASE_REF ||
    env.CI_MERGE_REQUEST_DIFF_BASE_SHA ||
    (before && !/^0+$/.test(before) ? before : fallback)
  );
}
// Missing or shallow history is a failure, never a skipped guard.
export function catalogMergeBase(ref = catalogBaseRef()): string {
  try {
    return execFileSync('git', ['merge-base', 'HEAD', ref], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    throw new Error(
      `Catalog debt guards need Git history containing ${ref}. Fetch it with full history, or set CATALOG_BASE_REF to the target branch or commit.`,
      { cause: error },
    );
  }
}
