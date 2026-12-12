import { describe, expect, test } from 'vitest';
import matched from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import unavailable from '../../../cypress/fixtures/constitution/mainnet-unavailable.json';
import unmatched from '../../../cypress/fixtures/constitution/mainnet-unmatched.json';
import previewMatched from '../../../cypress/fixtures/constitution/preview-matched.json';
import english from '../../../messages/en.json';
import {
  constitutionHistorySchema,
  constitutionView,
  ledgerNoticeMessages,
  retryLedger,
  type ConstitutionHistory,
} from '@/lib/constitutionHistory';

const parse = (value: unknown): ConstitutionHistory =>
  constitutionHistorySchema.parse(value);
const order = (history: ConstitutionHistory) =>
  history.versions.map((version) => version.id);
const unresolved = [
  ['unavailable', parse(unavailable)],
  ['unmatched', parse(unmatched)],
] as const;

describe('constitution history response', () => {
  test('accepts the three ledger states of GET /constitution', () => {
    for (const fixture of [matched, unavailable, unmatched, previewMatched])
      expect(constitutionHistorySchema.safeParse(fixture).success).toBe(true);
  });

  test('rejects a response whose current version contradicts its ledger status', () => {
    const cases = [
      { ...matched, inForceVersionId: null },
      { ...matched, inForceVersionId: 'not-in-history' },
      { ...unavailable, inForceVersionId: '2.4' },
      { ...unmatched, inForceVersionId: '2.4' },
      { ...unavailable, inForceVersionId: 'not-in-history' },
      { ...unmatched, inForceVersionId: 'not-in-history' },
      { ...unavailable, ledgerConstitution: unmatched.ledgerConstitution },
      { ...unmatched, ledgerConstitution: null },
      { ...matched, ledgerConstitution: null },
      { ...matched, versions: [...matched.versions, matched.versions[0]] },
    ];
    for (const value of cases)
      expect(constitutionHistorySchema.safeParse(value).success).toBe(false);
  });
});

describe.each(unresolved)('ledger %s', (status, history) => {
  test('shows its own notice and nothing is the version in force', () => {
    const view = constitutionView(history, null);
    expect(view.notice).toBe(status);
    expect(view.currentId).toBeNull();
    expect(view.selectedId).toBeNull();
    expect(view.showCurrentClaims).toBe(false);
    expect(view.rows.some((row) => row.inForce)).toBe(false);
    expect(view.rows.some((row) => row.status === 'in_force')).toBe(false);
  });

  test('keeps the returned history in its order, each with Read this version, no comparison against the current version', () => {
    const view = constitutionView(history, null);
    expect(view.rows.map((row) => row.id)).toEqual(order(history));
    expect(
      view.rows.every(
        (row) => row.readHref === `?version=${encodeURIComponent(row.id)}`,
      ),
    ).toBe(true);
    expect(view.rows.some((row) => row.compareWithCurrent)).toBe(false);
    expect(view.rows.some((row) => row.reading)).toBe(false);
  });

  test('does not call the newest enacted version in force, even when the response says so', () => {
    const claimed = {
      ...history,
      versions: history.versions.map((version, index) =>
        index === 0 ? { ...version, status: 'in_force' as const } : version,
      ),
    };
    const row = constitutionView(claimed, null).rows[0];
    expect(row).toMatchObject({ status: 'unconfirmed', inForce: false });
  });

  test('keeps an explicitly chosen older version, with its own notice and no current-only actions', () => {
    const view = constitutionView(history, '1.0');
    expect(view).toMatchObject({
      selectedId: '1.0',
      explicitSelection: true,
      notice: status,
      showCurrentClaims: false,
    });
    expect(view.rows.filter((row) => row.reading).map((row) => row.id)).toEqual(
      ['1.0'],
    );
  });

  test('an unknown version in the address selects nothing', () => {
    expect(constitutionView(history, '9.9')).toMatchObject({
      selectedId: null,
      explicitSelection: false,
    });
  });
});

describe('ledger matched', () => {
  test('selects the confirmed version and restores the current-only claims', () => {
    const view = constitutionView(parse(matched), null);
    expect(view).toMatchObject({
      notice: null,
      currentId: '2.4',
      selectedId: '2.4',
      explicitSelection: false,
      showCurrentClaims: true,
    });
    expect(view.rows.find((row) => row.id === '2.4')).toMatchObject({
      inForce: true,
      reading: true,
      compareWithCurrent: false,
      readHref: '?',
    });
    expect(view.rows.find((row) => row.id === '1.0')?.compareWithCurrent).toBe(
      true,
    );
  });

  test('an unknown version in the address shows the version in force (spec 13 §14 item 2)', () => {
    expect(constitutionView(parse(matched), 'nope')).toMatchObject({
      selectedId: '2.4',
      explicitSelection: false,
    });
  });

  test('on Preview selects the API-confirmed version even when it is not the first row', () => {
    const history = parse(previewMatched);
    const view = constitutionView(history, null);
    expect(history.versions[0].id).not.toBe(history.inForceVersionId);
    expect(view.selectedId).toBe('gov_action1preview0enacted');
    expect(view.rows.filter((row) => row.inForce).map((row) => row.id)).toEqual(
      ['gov_action1preview0enacted'],
    );
  });
});

describe('Try again', () => {
  test.each(unresolved)(
    'recovery from %s keeps a chosen version and selects the confirmed one only without a choice',
    (_, before) => {
      const retried = retryLedger(before, parse(matched));
      expect(retried.outcome).toBe('recovered');
      expect(constitutionView(retried.history, '1.0')).toMatchObject({
        selectedId: '1.0',
        explicitSelection: true,
        showCurrentClaims: true,
      });
      expect(constitutionView(retried.history, null).selectedId).toBe('2.4');
    },
  );

  test('an unresolved answer reports which explanation still holds', () => {
    expect(retryLedger(parse(unavailable), parse(unmatched)).outcome).toBe(
      'unmatched',
    );
    expect(retryLedger(parse(unmatched), parse(unavailable)).outcome).toBe(
      'unavailable',
    );
  });

  test('a failed history request keeps the list it had and is a separate outcome', () => {
    const before = parse(unavailable);
    expect(retryLedger(before, undefined)).toEqual({
      outcome: 'failed',
      history: before,
    });
  });

  test('never takes an answer from another network', () => {
    const before = parse(previewMatched);
    const mainnet = parse(matched);
    const retried = retryLedger(
      {
        ...before,
        ledgerStatus: 'unavailable',
        inForceVersionId: null,
        ledgerConstitution: null,
      },
      mainnet,
    );
    expect(retried.outcome).toBe('failed');
    expect(retried.history.network).toBe('preview');
    expect(order(retried.history)).not.toContain('2.4');
  });
});

describe('localizable explanations', () => {
  const lookup = (key: string) =>
    key
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)?.[part],
        english,
      );

  test('the two unresolved states have distinct titles and bodies in the catalog', () => {
    const a = ledgerNoticeMessages('unavailable');
    const b = ledgerNoticeMessages('unmatched');
    for (const key of [
      a.title,
      a.body,
      b.title,
      b.body,
      a.checkedAgain,
      b.checkedAgain,
    ])
      expect(typeof lookup(key), key).toBe('string');
    expect(lookup(a.title)).toBe("Current version couldn't be verified.");
    expect(lookup(b.title)).toBe(
      "The ledger's current constitution isn't in version history yet.",
    );
    expect(lookup(a.body)).not.toBe(lookup(b.body));
    expect(lookup(a.checkedAgain)).not.toBe(lookup(b.checkedAgain));
  });
});
