import { expect, test } from 'vitest';
import {
  baselineChanges,
  catalogBaseRef,
  catalogMergeBase,
  englishCopies,
  glossaryDrift,
  icuArguments,
  invariantMessage,
  parseGlossary,
} from './catalogGuards';

test('new English copies fail, whole-value brands and quote/placeholder-only messages pass', () => {
  expect(
    englishCopies(
      {
        'new.title': 'Preferences',
        brand: 'GovTool',
        quote: '“{text}”',
        placeholder: '{name}',
      },
      {
        'new.title': 'Preferences',
        brand: 'GovTool',
        quote: '“{text}”',
        placeholder: '{name}',
      },
    ),
  ).toEqual(['new.title']);
  expect(invariantMessage('Open GovTool')).toBe(false);
  expect(
    invariantMessage('{count, plural, one {one vote} other {# votes}}'),
  ).toBe(false);
});

test('baselines report stale entries separately from added or untracked debt', () => {
  expect(
    baselineChanges(['new'], ['translated', 'new'], ['translated']),
  ).toEqual({ untracked: [], stale: ['translated'], added: ['new'] });
  expect(baselineChanges(['new'], [], [])).toEqual({
    untracked: ['new'],
    stale: [],
    added: [],
  });
});

test('the profile vote wording is enforced in existing and future namespaces', () => {
  const glossary = [
    {
      source: 'Voted Yes',
      target: '賛成票',
      explanation: 'An explicit Yes vote.',
    },
  ];
  expect(
    glossaryDrift(
      {
        'governanceReference.vote.yes': 'Voted Yes',
        'future.vote': 'Voted Yes',
      },
      { 'governanceReference.vote.yes': '賛成に投票', 'future.vote': '賛成票' },
      glossary,
    ),
  ).toEqual(['governanceReference.vote.yes']);
});

test('ICU identities include nested branch arguments and rich-text tags, not option literals', () => {
  expect(
    icuArguments(
      '{n, plural, one {<link>{who}</link>} other {{kind, select, yes {{when, date}} other {# votes}}}}',
    ),
  ).toEqual(['arg:kind', 'arg:n', 'arg:when', 'arg:who', 'tag:link']);
  expect(() => icuArguments('{broken')).toThrow();
});

test('glossary CSV reads quoted commas, newlines, doubled quotes and CRLF', () => {
  expect(
    parseGlossary(
      'source,target,explanation\r\nNote,Notiz,"A note, not a vote.\nSay ""note""."\r\n',
    ),
  ).toEqual([
    {
      source: 'Note',
      target: 'Notiz',
      explanation: 'A note, not a vote.\nSay "note".',
    },
  ]);
});

test.each([
  'source,target\nNote,Notiz',
  'source,target,explanation\nNote,,Meaning',
  'source,target,explanation\nNote,Notiz,Meaning\nNote,Notiz,Meaning',
  'source,target,explanation\nNote,"Notiz,Meaning',
  'source,target,explanation\nNote,"Notiz"oops,Meaning',
])('invalid glossary is rejected: %s', (csv) => {
  expect(() => parseGlossary(csv)).toThrow();
});

test('the catalog base prefers an explicit ref, then the MR base, then a real previous push', () => {
  expect(
    catalogBaseRef({
      CATALOG_BASE_REF: 'origin/dev',
      CI_MERGE_REQUEST_DIFF_BASE_SHA: 'abc',
    }),
  ).toBe('origin/dev');
  expect(
    catalogBaseRef({
      CI_MERGE_REQUEST_DIFF_BASE_SHA: 'abc',
      CI_COMMIT_BEFORE_SHA: 'def',
    }),
  ).toBe('abc');
  expect(catalogBaseRef({ CI_COMMIT_BEFORE_SHA: 'def' })).toBe('def');
});

test('first feature pushes and local runs use the maintained integration branch', () => {
  expect(
    catalogBaseRef({
      CI_COMMIT_BRANCH: 'fix/translation',
      CI_COMMIT_BEFORE_SHA: '0'.repeat(40),
      CI_DEFAULT_BRANCH: 'main',
    }),
  ).toBe('origin/dev');
  expect(catalogBaseRef({})).toBe('origin/dev');
});

test.each(['dev', 'main'])('%s does not fall back to its own tip', (branch) => {
  expect(
    catalogBaseRef({
      CI_COMMIT_BRANCH: branch,
      CI_COMMIT_BEFORE_SHA: '0'.repeat(40),
      CI_DEFAULT_BRANCH: 'main',
    }),
  ).toBe('HEAD^1');
  expect(
    catalogBaseRef({
      CI_COMMIT_BRANCH: branch,
      CI_COMMIT_BEFORE_SHA: 'previous',
      CI_DEFAULT_BRANCH: 'main',
    }),
  ).toBe('previous');
});

test('missing catalog history fails with the way to supply it', () => {
  expect(() => catalogMergeBase('refs/heads/no-such-catalog-base')).toThrow(
    /refs\/heads\/no-such-catalog-base[\s\S]*CATALOG_BASE_REF/,
  );
});

test('number-placeholder-only copy is invariant, prose around a number is not', () => {
  expect(invariantMessage('{label} · {count, number}')).toBe(true);
  expect(invariantMessage('Count: {count, number}')).toBe(false);
  expect(invariantMessage('{type} · {size} MB')).toBe(true);
  expect(invariantMessage('{count} / 255')).toBe(true);
  expect(invariantMessage('Round 1')).toBe(true);
  expect(invariantMessage('Both rounds')).toBe(false);
  expect(invariantMessage('Upload {size} MB')).toBe(false);
});
