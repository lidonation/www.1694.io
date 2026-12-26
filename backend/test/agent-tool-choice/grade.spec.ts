import { expect, it } from 'vitest';
import { browserCatalogue } from '../../src/mcp/agent-tools/catalogue';
import {
  type Call,
  count,
  countOrWord,
  grade,
  near,
  type Question,
} from './grade';
import { questions } from './questions';

const question = (change: Partial<Question> = {}): Question => ({
  id: 'q',
  ask: 'Who?',
  tools: [['get_drep']],
  facts: ['Ada'],
  ...change,
});
const call = (tool: string, outcome: Call['outcome'] = 'ok'): Call => ({
  tool,
  input: {},
  outcome,
});

it('passes an answer that has the facts and used the expected tool', () => {
  expect(
    grade(question(), [call('get_drep')], 'It is ADA.\n\nFound: yes', {}),
  ).toEqual({ passed: true, problems: [], strayTools: [] });
});

it.each([
  ['the tool was not called', [call('search')], 'Ada\nFound: yes'],
  ['its only call failed', [call('get_drep', 'failed')], 'Ada\nFound: yes'],
  ['a fact is missing', [call('get_drep')], 'Bob\nFound: yes'],
  ['it says nothing was found', [call('get_drep')], 'Ada\nFound: no'],
  ['the closing line is missing', [call('get_drep')], 'Ada'],
])('fails when %s', (_, calls, answer) => {
  expect(grade(question(), calls, answer, {}).passed).toBe(false);
});

it('accepts any tool of a group, and names the tools that were not expected', () => {
  const either = question({ tools: [['list_dreps', 'get_drep']] });
  const calls = [
    call('search'),
    call('list_surveys'),
    call('get_voter'),
    call('list_dreps'),
  ];
  expect(grade(either, calls, 'Ada\nFound: yes', {})).toEqual({
    passed: true,
    problems: [],
    // Lists and search are how an agent is meant to find an ID.
    strayTools: ['get_voter'],
  });
});

it('fails an invented answer to a question that no tool can answer', () => {
  const none = question({ tools: [], facts: [], invented: [/\$\d/] });
  expect(grade(none, [], 'I cannot tell.\nFound: no', {}).passed).toBe(true);
  expect(grade(none, [], 'It is Bob.\nFound: yes', {}).passed).toBe(false);
  expect(grade(none, [], 'About $2.\nFound: no', {}).passed).toBe(false);
});

it.each([
  ['1,448,126,491.52 ada', true],
  ['₳1.45 billion', true],
  ['1448M ADA', true],
  ['1.5 billion', false],
  ['1,448 ada', false],
])('compares the number in %s', (answer, matches) => {
  const fact = question({ facts: [near('1448126491.516714')] });
  const { passed } = grade(
    fact,
    [call('get_drep')],
    `${answer}\nFound: yes`,
    {},
  );
  expect(passed).toBe(matches);
});

it.each([
  ['in epoch 537, as planned', true],
  ['epoch 537.', true],
  ['5537', false],
  ['537,000', false],
  ['1.537', false],
])('finds the exact number in %s', (answer, matches) => {
  expect(count(537).test(answer)).toBe(matches);
});

it('takes a small number as a word, but not from inside a year', () => {
  expect(countOrWord(6).test('It has Six rounds')).toBe(true);
  expect(countOrWord(6).test('It has 6 rounds')).toBe(true);
  expect(countOrWord(6).test('Cardano Budget 2026')).toBe(false);
});

it('does not call looking around a stray when there is nothing to find', () => {
  const none = question({ tools: [], facts: [], invented: [/never/] });
  const calls = [call('get_activity')];
  expect(grade(none, calls, 'Found: no', {}).strayTools).toEqual([]);
});

it('takes facts that change from a read made during the run', () => {
  const live = question({ facts: (read) => [String(read.name)] });
  const answer = 'Grace\nFound: yes';
  expect(
    grade(live, [call('get_drep')], answer, { name: 'Grace' }).passed,
  ).toBe(true);
  expect(grade(live, [call('get_drep')], answer, { name: 'Ada' }).passed).toBe(
    false,
  );
});

it('has a question for every tool, and some that no tool can answer', () => {
  const names = browserCatalogue.map(({ name }) => name);
  const expected = questions.flatMap(({ tools }) => tools.flat());
  expect(names.filter((name) => !expected.includes(name))).toEqual([]);
  expect(expected.filter((name) => !names.includes(name))).toEqual([]);
  expect(
    questions.filter(({ tools }) => !tools.length).length,
  ).toBeGreaterThanOrEqual(4);
});

it('has complete questions that do not name a tool', () => {
  const ids = questions.map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const { id, ask, tools, facts, read, invented } of questions) {
    expect(ask, id).not.toMatch(/\b(get|list|open)_[a-z]/);
    if (typeof facts === 'function') expect(read, id).toBeDefined();
    else expect(facts.length > 0, id).toBe(tools.length > 0);
    expect(Boolean(invented), id).toBe(tools.length === 0);
  }
});

it('reads known answers with valid input', () => {
  for (const { id, read } of questions) {
    if (!read) continue;
    const tool = browserCatalogue.find(({ name }) => name === read[0]);
    expect(tool?.input.safeParse(read[1]).success, id).toBe(true);
  }
});
