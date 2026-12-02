import { expect, test } from 'vitest';
import {
  changeProposalScope,
  correctedProposalAddress,
  dropsPollSort,
  proposalQuery,
} from '@/lib/proposalScope';
import fixture from '../../cypress/fixtures/cycle-proposal-list.json';
const poll = { kind: 'drep-poll' };
const committee = { kind: 'committee' };

test('group change explicitly selects default, drops scoped filters and resets page, preserving shared state', () => {
  const address =
    'group=old&cycle=old&page=4&categories=x&committees=y&search=a&sort=pollYesShare&order=asc&onchain=linked';
  const next = new URLSearchParams(
    changeProposalScope(address, 'group', 'new', {
      defaultCycle: 'round-2',
      mechanism: poll,
    }),
  );
  expect(Object.fromEntries(next)).toEqual({
    group: 'new',
    cycle: 'round-2',
    search: 'a',
    sort: 'pollYesShare',
    order: 'asc',
    onchain: 'linked',
  });
});
test('cycle change preserves every other state except page', () => {
  expect(
    changeProposalScope(
      'group=g&cycle=a&page=3&categories=x&search=s',
      'cycle',
      'b',
    ),
  ).toBe('group=g&cycle=b&categories=x&search=s');
});
test('correction changes scope and drops only named unsupported filters, idempotently', () => {
  const result = { ...fixture, droppedFilters: ['categories'] };
  const next = correctedProposalAddress(
    'group=nope&cycle=nope&categories=x&search=s',
    result,
  );
  expect(next).toBe('group=intersect&cycle=2025-cardano-budget&search=s');
  expect(correctedProposalAddress(next, result)).toBe(next);
});

test('poll-only sorts are explicitly removed for non-poll groups rather than producing a rejected API request', () => {
  expect(
    new URLSearchParams(
      changeProposalScope('sort=pollYesShare&order=asc', 'group', 'new', {
        defaultCycle: 'round-1',
        mechanism: committee,
      }),
    ).has('sort'),
  ).toBe(false);
  expect(
    new URLSearchParams(
      changeProposalScope('sort=budget&order=asc', 'group', 'new', {
        defaultCycle: 'round-1',
        mechanism: committee,
      }),
    ).get('sort'),
  ).toBe('budget');
});

test('poll-sort compatibility follows the target group and the last-value query reader', () => {
  expect(dropsPollSort('pollResponses', { mechanism: committee })).toBe(true);
  expect(dropsPollSort('pollResponses', { mechanism: poll })).toBe(false);
  expect(dropsPollSort('budget', { mechanism: committee })).toBe(false);
  expect(dropsPollSort('pollYesShare', undefined)).toBe(true);
  expect(
    proposalQuery({ group: ['old', 'new'], search: '', page: undefined }),
  ).toBe('group=new&search=');
});
