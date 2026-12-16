import { expect, test } from 'vitest';
import {
  parseSurveyListParams,
  surveyListRequest,
  surveyOrders,
  surveyRoles,
  surveySearchText,
  surveySources,
  surveyStatuses,
  writeSurveyListParams,
  type SurveyListState,
} from '@/lib/surveyListParams';

test('unknown, repeated or out-of-range values fall back to the defaults', () => {
  expect(
    parseSurveyListParams({
      status: 'pending',
      role: '5',
      source: 'unrecognized',
      linked: 'true',
      mine: ['1', '1'],
      order: 'oldest',
    }),
  ).toEqual({ q: '', linked: false, mine: false, order: 'newest' });
  expect(parseSurveyListParams({ role: '' }).role).toBeUndefined();
  expect(parseSurveyListParams({ role: '0' }).role).toBe(0);
  expect(writeSurveyListParams(parseSurveyListParams({})).toString()).toBe('');
});

test('the bare page requests newest first, including on subsequent pages', () => {
  const state = parseSurveyListParams({});
  expect(surveyListRequest(state).toString()).toBe('order=newest');
  expect(surveyListRequest(state, 'next-page').toString()).toBe(
    'order=newest&after=next-page',
  );
});

test('closing soonest remains a shareable sort choice', () => {
  const state = parseSurveyListParams({ order: 'closing', status: 'open' });
  const url = writeSurveyListParams(state);
  expect(url.toString()).toBe('status=open&order=closing');
  expect(parseSurveyListParams(url)).toEqual(state);
});

test('a search keeps at most 256 UTF-8 bytes without splitting a character', () => {
  const japanese = surveySearchText('ア'.repeat(100));
  expect(new TextEncoder().encode(japanese).length).toBe(255);
  expect(japanese).toBe('ア'.repeat(85));
  expect(surveySearchText('a\u0007b')).toBe('');
  expect(surveySearchText('  padded  ')).toBe('padded');
});

// Seeded so a failure always reproduces; 500 states cover every combination.
test('any list state survives the URL and becomes the same read', () => {
  let seed = 670;
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed % n;
  };
  const maybe = <T>(values: readonly T[]) =>
    next(values.length + 1) === 0 ? undefined : values[next(values.length)];
  const alphabet = [
    'a',
    'Z',
    ' ',
    '&',
    '+',
    '=',
    '?',
    '#',
    'ü',
    'ア',
    '🗳',
    '%',
  ];
  for (let i = 0; i < 500; i++) {
    const state: SurveyListState = {
      q: surveySearchText(
        Array.from(
          { length: next(12) },
          () => alphabet[next(alphabet.length)],
        ).join(''),
      ),
      status: maybe(surveyStatuses),
      role: maybe(surveyRoles),
      source: maybe(surveySources),
      linked: next(2) === 1,
      mine: next(2) === 1,
      order: surveyOrders[next(surveyOrders.length)]!,
    };
    const url = writeSurveyListParams(state).toString();
    const parsed = parseSurveyListParams(new URLSearchParams(url));
    expect(parsed).toEqual(
      Object.fromEntries(
        Object.entries(state).filter(([, value]) => value !== undefined),
      ),
    );
    expect(surveyListRequest(parsed).toString()).toBe(
      surveyListRequest(state).toString(),
    );
  }
});
