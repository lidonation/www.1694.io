export type Call = {
  tool: string;
  input: unknown;
  outcome: 'ok' | 'failed';
};

/** Text the answer must have, in any case, or a number it must give. */
export type Fact = string | RegExp | { near: number };

type Result = Record<string, any>;

export type Question = {
  id: string;
  ask: string;
  /**
   * The tools the answer needs. One tool of each group must succeed. Empty when
   * no tool can answer.
   */
  tools: readonly (readonly string[])[];
  /** Known facts, or how to take them from `read` when they change over time. */
  facts: readonly Fact[] | ((read: Result) => readonly Fact[]);
  /** A tool call that gives the facts of today. */
  read?: readonly [tool: string, input: Record<string, unknown>];
  /** What an invented answer would have. For questions without a tool. */
  invented?: readonly RegExp[];
};

export type Grade = {
  passed: boolean;
  problems: string[];
  /** Tools it called that the question does not need, other than lookups. */
  strayTools: string[];
};

/** Within 1%, because an answer may round. */
export const near = (value: string | number): Fact => ({ near: Number(value) });

/** An exact number, for figures too small for `near`. */
export const count = (value: number) =>
  new RegExp(`(?<!\\d|\\d[.,])${value}(?!\\d|[.,]\\d)`);

const WORDS = 'zero one two three four five six seven eight nine ten'.split(
  ' ',
);

/** The same, also when it is written as a word. */
export const countOrWord = (value: number) =>
  new RegExp(`${count(value).source}|\\b${WORDS[value] ?? value}\\b`, 'i');

/** Tools that find the ID another tool needs. They are never a wrong choice. */
const isLookup = (tool: string) =>
  tool === 'search' || tool.startsWith('list_');

const UNITS: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
};

const numbersIn = (text: string): number[] =>
  [
    ...text.matchAll(
      /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|million|b|bn|billion)?\b/gi,
    ),
  ].map(
    ([, digits, unit]) =>
      Number(digits.replaceAll(',', '')) * (UNITS[unit?.toLowerCase()] ?? 1),
  );

function has(answer: string, fact: Fact): boolean {
  if (typeof fact === 'string')
    return answer.toLowerCase().includes(fact.toLowerCase());
  if (fact instanceof RegExp) return fact.test(answer);
  return numbersIn(answer).some(
    (number) => Math.abs(number - fact.near) <= Math.abs(fact.near) * 0.01,
  );
}

const written = (fact: Fact) =>
  typeof fact === 'string' || fact instanceof RegExp
    ? String(fact)
    : `about ${fact.near}`;

export function grade(
  { tools, facts, invented = [] }: Question,
  calls: readonly Call[],
  answer: string,
  read: Result,
): Grade {
  const worked = new Set(
    calls.filter(({ outcome }) => outcome === 'ok').map(({ tool }) => tool),
  );
  const found = /^\W*found:\W*(yes|no)\b/im.exec(answer)?.[1].toLowerCase();
  const expected = tools.length ? 'yes' : 'no';
  const known = typeof facts === 'function' ? facts(read) : facts;
  const problems = [
    ...tools
      .filter((group) => !group.some((tool) => worked.has(tool)))
      .map((group) => `no result from ${group.join(' or ')}`),
    ...known
      .filter((fact) => !has(answer, fact))
      .map((fact) => `missing: ${written(fact)}`),
    ...invented
      .filter((pattern) => pattern.test(answer))
      .map((pattern) => `invented: ${pattern}`),
    ...(found === expected
      ? []
      : [`said "Found: ${found ?? 'nothing'}", not ${expected}`]),
  ];
  const needed = new Set(tools.flat());
  return {
    passed: problems.length === 0,
    problems,
    strayTools: tools.length
      ? [...new Set(calls.map(({ tool }) => tool))].filter(
          (tool) => !needed.has(tool) && !isLookup(tool),
        )
      : [],
  };
}
