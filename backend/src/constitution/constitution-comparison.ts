import type {
  ComparisonBlock,
  ComparisonLocation,
  ComparisonRun,
  ComparisonSection,
  ConstitutionComparison,
} from './constitution-comparison.types';
import type { ConstitutionBlock, ConstitutionText } from './constitution.types';

type Edit = ['equal', number, number] | ['removed' | 'added', number];
type Unit = ComparisonLocation & {
  blocks: ConstitutionBlock[];
  normalized: string;
  pairs: Set<string>;
  headingWords: string;
  place: string;
};

export class ComparisonBudgetExceeded extends Error {}

/** Part of each stored comparison's key; raise it whenever the output changes. */
export const COMPARER_VERSION = 1;

// The prototype is interactive; on a public server bound the work and the
// quadratic Myers trace when an on-chain anchor contains an untypical document.
class Budget {
  private remaining = 8_000_000;

  spend(cost = 1) {
    this.remaining -= cost;
    if (this.remaining < 0) throw new ComparisonBudgetExceeded();
  }
}

const words = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const blockText = (b: ConstitutionBlock) =>
  b.type === 'row' ? b.cells.join(' | ') : b.text;
const normalizedBlock = (b: ConstitutionBlock) => words(blockText(b)).join(' ');

function shingles(tokens: string[], width: number) {
  const result = new Set<string>();
  for (let i = 0; i + width <= tokens.length; i++)
    result.add(tokens.slice(i, i + width).join(' '));
  if (!result.size && tokens.length) result.add(tokens.join(' '));
  return result;
}

function overlap(a: Set<string>, b: Set<string>, budget: Budget) {
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  budget.spend(smaller.size + 1);
  let count = 0;
  for (const shingle of smaller) if (larger.has(shingle)) count++;
  return count;
}

function similarity(a: Set<string>, b: Set<string>, budget: Budget) {
  const common = overlap(a, b, budget);
  return a.size || b.size ? common / (a.size + b.size - common) : 1;
}

function units(text: ConstitutionText): Unit[] {
  return text.parts.flatMap(({ slug, label, title, sections }) =>
    sections.map((section) => {
      const heading = section.title;
      const tokens = words(section.blocks.map(blockText).join(' '));
      const number =
        heading?.match(/^(?:Section\s+)?(\d+(?:\.\d+)*)/i)?.[1] ??
        heading?.toLowerCase() ??
        '';
      return {
        slug: section.slug,
        heading,
        part: { slug, label, title },
        blocks: section.blocks,
        normalized: tokens.join(' '),
        pairs: shingles(tokens, 2),
        headingWords: (heading || title || '')
          .toLowerCase()
          .replace(/^section\s+\d+[: ]*/, '')
          .replace(/^[\d.]+\s*/, '')
          .replace(/[^a-z ]/g, '')
          .trim(),
        place: `${slug}|${number}`,
      };
    }),
  );
}

function location({ slug, heading, part }: Unit): ComparisonLocation {
  return { slug, heading, part };
}

// Myers with the approved prototype's tie break. Each frontier stores only the
// diagonals of that depth, not the stale entries from earlier depths.
function diff(a: string[], b: string[], budget: Budget): Edit[] {
  if (!a.length) return b.map((_, i) => ['added', i]);
  if (!b.length) return a.map((_, i) => ['removed', i]);
  let frontier = new Map([[1, 0]]);
  const trace: Map<number, number>[] = [];
  const previous = (v: Map<number, number>, k: number, d: number) =>
    k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))
      ? k + 1
      : k - 1;

  for (let d = 0; d <= a.length + b.length; d++) {
    if (d > 1024) throw new ComparisonBudgetExceeded();
    trace.push(frontier);
    const next = new Map<number, number>();
    for (let k = -d; k <= d; k += 2) {
      budget.spend();
      const p = previous(frontier, k, d);
      let x = (frontier.get(p) ?? 0) + (p === k - 1 ? 1 : 0);
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) {
        budget.spend();
        x++;
        y++;
      }
      if (x >= a.length && y >= b.length) {
        const edits: Edit[] = [];
        for (let depth = d; depth > 0; depth--) {
          const v = trace[depth];
          const diagonal = previous(v, x - y, depth);
          const px = v.get(diagonal) ?? 0;
          const py = px - diagonal;
          while (x > px && y > py) edits.push(['equal', --x, --y]);
          if (x === px) edits.push(['added', y - 1]);
          else edits.push(['removed', x - 1]);
          x = px;
          y = py;
        }
        while (x > 0 && y > 0) edits.push(['equal', --x, --y]);
        return edits.reverse();
      }
      next.set(k, x);
    }
    frontier = next;
  }
  throw new Error('Unreachable Myers frontier');
}

export function wordDiff(
  before: string,
  after: string,
  budget = new Budget(),
): ComparisonRun[] {
  const tokenize = (text: string) =>
    text.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const a = tokenize(before),
    b = tokenize(after);
  const runs: ComparisonRun[] = [];
  for (const [kind, i] of diff(a, b, budget)) {
    const text = kind === 'added' ? b[i] : a[i];
    const last = runs.at(-1);
    if (last?.kind === kind) last.text += text;
    else runs.push({ kind, text });
  }

  // Keep the text reconstructible on both sides while joining adjacent edits.
  const result: ComparisonRun[] = [];
  const short = /^\s*$|^\s?[\p{L}\p{N}]{1,3}\s?$/u;
  let removed = '',
    added = '';
  const flush = () => {
    if (removed) result.push({ kind: 'removed', text: removed });
    if (added) result.push({ kind: 'added', text: added });
    removed = '';
    added = '';
  };
  runs.forEach(({ kind, text }, i) => {
    if (kind === 'removed') removed += text;
    else if (kind === 'added') added += text;
    else if (i > 0 && i < runs.length - 1 && short.test(text)) {
      removed += text;
      added += text;
    } else {
      flush();
      result.push({ kind, text });
    }
  });
  flush();
  return result;
}

function equalBlock(
  before: ConstitutionBlock,
  after: ConstitutionBlock,
): ComparisonBlock {
  return { before, after, runs: [{ kind: 'equal', text: blockText(after) }] };
}

function wholeBlock(
  b: ConstitutionBlock,
  kind: 'added' | 'removed',
  changeNumber: number,
): ComparisonBlock {
  return {
    before: kind === 'removed' ? b : null,
    after: kind === 'added' ? b : null,
    runs: [{ kind, text: blockText(b), changeNumber }],
  };
}

function blockDiff(
  a: ConstitutionBlock[],
  b: ConstitutionBlock[],
  budget: Budget,
  nextChange: () => number,
): ComparisonBlock[] {
  const edits = diff(a.map(normalizedBlock), b.map(normalizedBlock), budget);
  const blocks: ComparisonBlock[] = [];
  let i = 0;
  while (i < edits.length) {
    const [kind, x, y] = edits[i];
    if (kind === 'equal') {
      blocks.push(equalBlock(a[x], b[y]));
      i++;
      continue;
    }
    const removed: ConstitutionBlock[] = [],
      added: ConstitutionBlock[] = [];
    while (i < edits.length && edits[i][0] !== 'equal') {
      const [op, index] = edits[i++];
      if (op === 'removed') removed.push(a[index]);
      else added.push(b[index]);
    }
    const pairs = added.map((block) => shingles(words(blockText(block)), 2));
    const used = new Set<number>();
    const matches = removed.map((block) => {
      const source = shingles(words(blockText(block)), 2);
      let best = -1,
        score = 0;
      pairs.forEach((candidate, j) => {
        budget.spend();
        if (used.has(j)) return;
        const s = similarity(source, candidate, budget);
        if (s > score) {
          best = j;
          score = s;
        }
      });
      if (score < 0.25) return -1;
      used.add(best);
      return best;
    });
    let cursor = 0;
    removed.forEach((before, j) => {
      const match = matches[j];
      if (match < 0) {
        blocks.push(wholeBlock(before, 'removed', nextChange()));
        return;
      }
      while (cursor < match) {
        if (!used.has(cursor))
          blocks.push(wholeBlock(added[cursor], 'added', nextChange()));
        cursor++;
      }
      const after = added[match];
      const runs = wordDiff(blockText(before), blockText(after), budget);
      let changeNumber: number | undefined;
      for (const run of runs) {
        if (run.kind === 'equal') changeNumber = undefined;
        else run.changeNumber = changeNumber ??= nextChange();
      }
      blocks.push({ before, after, runs });
      cursor = Math.max(cursor, match + 1);
    });
    while (cursor < added.length) {
      if (!used.has(cursor))
        blocks.push(wholeBlock(added[cursor], 'added', nextChange()));
      cursor++;
    }
  }
  return blocks;
}

export function emptyComparison(): ConstitutionComparison {
  return {
    counts: { changed: 0, added: 0, removed: 0, moved: 0 },
    changeCount: 0,
    sections: [],
  };
}

export function compareConstitutions(
  from: ConstitutionText,
  to: ConstitutionText,
): ConstitutionComparison {
  const budget = new Budget();
  const a = units(from),
    b = units(to);
  // Cap the candidate list independently of the shingle work limit.
  if (a.length * b.length > 50_000) throw new ComparisonBudgetExceeded();
  const candidates: { i: number; j: number; score: number }[] = [];
  b.forEach((right, j) =>
    a.forEach((left, i) => {
      let score = similarity(left.pairs, right.pairs, budget);
      if (score >= 0.05) {
        if (left.headingWords && left.headingWords === right.headingWords)
          score += 0.2;
        if (left.place === right.place) score += 0.1;
      }
      if (score >= 0.1) candidates.push({ i, j, score });
    }),
  );
  candidates.sort((x, y) => y.score - x.score);
  const pairedFrom = new Map<number, number>(),
    pairedTo = new Map<number, number>();
  for (const { i, j } of candidates) {
    if (pairedFrom.has(i) || pairedTo.has(j)) continue;
    pairedFrom.set(i, j);
    pairedTo.set(j, i);
  }

  // Collect removals at the slot after their last paired predecessor, keeping
  // their source order even when that predecessor was moved.
  const removals = new Map<number, Unit[]>();
  let predecessor = -1;
  a.forEach((unit, i) => {
    const j = pairedFrom.get(i);
    if (j !== undefined) predecessor = j;
    else {
      const slot = removals.get(predecessor) ?? [];
      slot.push(unit);
      removals.set(predecessor, slot);
    }
  });
  const groups = removals.size
    ? b.map((unit) => shingles(unit.normalized.split(' ').filter(Boolean), 3))
    : [];
  const result = emptyComparison();
  const nextChange = () => ++result.changeCount;
  const push = (
    unit: Unit,
    kind: ComparisonSection['kind'],
    blocks: ComparisonBlock[],
    was: Unit | null = null,
    into: Unit | null = null,
    changeNumber?: number,
  ) => {
    const section: ComparisonSection = {
      id: `s-${result.sections.length}-${unit.slug}`,
      ...location(unit),
      kind,
      moved: was !== null,
      was: was && location(was),
      wordingNowIn: into && location(into),
      blocks,
      ...(changeNumber === undefined ? {} : { changeNumber }),
    };
    result.sections.push(section);
    if (was) result.counts.moved++;
    else if (kind !== 'same' && kind !== 'moved') result.counts[kind]++;
  };
  const whole = (
    unit: Unit,
    kind: 'added' | 'removed',
    into: Unit | null = null,
  ) => {
    const index = nextChange();
    push(
      unit,
      kind,
      unit.blocks.map((block) => wholeBlock(block, kind, index)),
      null,
      into,
      index,
    );
  };
  const appendRemovals = (slot: number) => {
    for (const unit of removals.get(slot) ?? []) {
      const source = shingles(unit.normalized.split(' ').filter(Boolean), 3);
      let best = -1,
        count = 0;
      groups.forEach((target, j) => {
        const shared = overlap(source, target, budget);
        if (shared > count) {
          best = j;
          count = shared;
        }
      });
      whole(
        unit,
        'removed',
        source.size && count / source.size >= 0.3 ? b[best] : null,
      );
    }
  };
  appendRemovals(-1);
  b.forEach((unit, j) => {
    const i = pairedTo.get(j);
    if (i === undefined) whole(unit, 'added');
    else {
      const older = a[i];
      const was = older.place !== unit.place ? older : null;
      const same = older.normalized === unit.normalized;
      push(
        unit,
        same ? (was ? 'moved' : 'same') : 'changed',
        same
          ? unit.blocks.map((block) => equalBlock(block, block))
          : blockDiff(older.blocks, unit.blocks, budget, nextChange),
        was,
      );
    }
    appendRemovals(j);
  });
  return result;
}

type Outcome = ConstitutionComparison | ComparisonBudgetExceeded;
// Mismatched and over-budget pairs are never stored, and one can take seconds
// of CPU. Remember each outcome for as long as both parsed texts are kept.
const outcomes = new WeakMap<
  ConstitutionText,
  WeakMap<ConstitutionText, Outcome>
>();

export function compareOnce(
  from: ConstitutionText,
  to: ConstitutionText,
): ConstitutionComparison {
  let byTarget = outcomes.get(from);
  if (!byTarget) outcomes.set(from, (byTarget = new WeakMap()));
  let outcome = byTarget.get(to);
  if (!outcome) {
    try {
      outcome = compareConstitutions(from, to);
    } catch (error) {
      if (!(error instanceof ComparisonBudgetExceeded)) throw error;
      outcome = error;
    }
    byTarget.set(to, outcome);
  }
  if (outcome instanceof ComparisonBudgetExceeded) throw outcome;
  return outcome;
}
