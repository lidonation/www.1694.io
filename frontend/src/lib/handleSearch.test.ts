import { describe, expect, test } from 'vitest';
import {
  displayHandleQuery,
  isExplicitHandleQuery,
  resolveHandleParam,
} from './handleSearch';

describe('isExplicitHandleQuery', () => {
  test.each([['$ada'], ['$ADA'.toLowerCase() + '@drep'], ['$hopper']])(
    'accepts %s',
    (query) => {
      expect(isExplicitHandleQuery(query)).toBe(true);
    },
  );

  test('accepts a subhandle', () => {
    expect(isExplicitHandleQuery('$kj@hidden_figure')).toBe(true);
  });

  test.each([
    ['ada', 'ordinary text'],
    ['drep1abcdefghij', 'a DRep ID'],
    ['', 'empty input'],
    ['$', 'a lone dollar sign'],
    ['$.', 'a dot name'],
    ['$..', 'a double dot name'],
    ['$UPPER', 'upper case'],
    ['$a name', 'a name with a space'],
  ])('ignores %s (%s)', (query) => {
    expect(isExplicitHandleQuery(query)).toBe(false);
  });

  test('rejects names longer than the protocol allows', () => {
    expect(isExplicitHandleQuery(`$${'a'.repeat(16)}`)).toBe(false);
    expect(isExplicitHandleQuery(`$${'a'.repeat(29)}@b`)).toBe(false);
  });
});

describe('displayHandleQuery', () => {
  test('adds the missing dollar sign', () => {
    expect(displayHandleQuery('$hopper')).toBe('$hopper');
  });
});

describe('resolveHandleParam', () => {
  test('strips the dollar sign and lower-cases', () => {
    expect(resolveHandleParam(' $Hopper ')).toBe('hopper');
  });
});
