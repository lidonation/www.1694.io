import { describe, expect, test } from 'vitest';
import matched from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import unavailable from '../../../cypress/fixtures/constitution/mainnet-unavailable.json';
import previewMatched from '../../../cypress/fixtures/constitution/preview-matched.json';
import {
  constitutionHistorySchema,
  constitutionView,
  type ConstitutionHistory,
} from '@/lib/constitutionHistory';
import {
  appendixOneSlug,
  compareDefaults,
  guardrailsScriptSince,
  historyLine,
  shortHash,
} from '@/lib/constitutionReader';

const parse = (value: unknown): ConstitutionHistory =>
  constitutionHistorySchema.parse(value);
const mainnet = parse(matched);
const byId = (history: ConstitutionHistory, id: string) =>
  history.versions.find((version) => version.id === id)!;

describe('Version history lines (spec 13 §4 item 3)', () => {
  test('give each of the five mainnet versions its own epochs', () => {
    const view = constitutionView(mainnet, null);
    expect(
      view.rows.map((row) => historyLine(byId(mainnet, row.id), row.status)),
    ).toEqual([
      { key: 'hInForce', e: 609 },
      { key: 'hNotRatified', a: 586, b: 593 },
      { key: 'hNotRatified', a: 574, b: 581 },
      { key: 'hReplaced', a: 542, b: 608 },
      { key: 'hInterim', a: 507, b: 541 },
    ]);
  });

  test('an unconfirmed version says when it entered force, not that it is in force', () => {
    expect(historyLine(byId(mainnet, '2.4'), 'unconfirmed')).toEqual({
      key: 'hEntered',
      e: 609,
    });
  });

  test('a live proposal and missing epochs never invent a line', () => {
    const preview = parse(previewMatched);
    expect(
      historyLine(byId(preview, 'gov_action1preview0pending'), 'proposed'),
    ).toEqual({ key: 'hProposed', a: 1112 });
    expect(
      historyLine(
        { ...byId(mainnet, '1.0'), leftForceEpoch: null },
        'replaced',
      ),
    ).toBeNull();
    expect(
      historyLine(
        { ...byId(mainnet, '2.3'), submittedEpoch: null },
        'not_ratified',
      ),
    ).toBeNull();
  });
});

describe('Compare two versions defaults (spec 13 §2 item 13)', () => {
  test('the version in force against the one it replaced', () => {
    expect(compareDefaults(mainnet, constitutionView(mainnet, '2.3'))).toEqual({
      from: '1.0',
      to: '2.4',
    });
    const preview = parse(previewMatched);
    expect(compareDefaults(preview, constitutionView(preview, null))).toEqual({
      from: 'interim',
      to: 'gov_action1preview0enacted',
    });
  });

  test('nothing is chosen while the ledger has not confirmed a version (§7.1 item 3)', () => {
    const history = parse(unavailable);
    expect(compareDefaults(history, constitutionView(history, '1.0'))).toEqual({
      from: null,
      to: null,
    });
  });
});

describe('the guardrails script (spec 13 §5 item 2)', () => {
  test('mainnet has kept one script since the Interim Constitution', () => {
    for (const id of ['2.4', '2.3', '1.0', 'interim'])
      expect(guardrailsScriptSince(mainnet, byId(mainnet, id))).toEqual({
        epoch: 507,
        keptByAll: true,
      });
  });

  test('a changed script starts its own run and no longer claims every version', () => {
    const changed = {
      ...mainnet,
      versions: mainnet.versions.map((version) =>
        version.id === '2.4'
          ? { ...version, guardrailsScriptHash: 'b'.repeat(56) }
          : version,
      ),
    };
    expect(guardrailsScriptSince(changed, byId(changed, '2.4'))).toEqual({
      epoch: 609,
      keptByAll: false,
    });
    expect(guardrailsScriptSince(changed, byId(changed, '1.0'))).toEqual({
      epoch: 507,
      keptByAll: false,
    });
    expect(
      guardrailsScriptSince(changed, {
        ...byId(changed, '2.3'),
        guardrailsScriptHash: 'c'.repeat(56),
      }),
    ).toBeNull();
    expect(
      guardrailsScriptSince(mainnet, {
        ...byId(mainnet, '2.4'),
        guardrailsScriptHash: null,
      }),
    ).toBeNull();
  });

  test('a version without a script does not count as having kept it', () => {
    const withoutScript = {
      ...mainnet,
      versions: mainnet.versions.map((version) =>
        version.id === '2.0'
          ? { ...version, guardrailsScriptHash: null }
          : version,
      ),
    };
    expect(
      guardrailsScriptSince(withoutScript, byId(withoutScript, '2.4')),
    ).toEqual({ epoch: 507, keptByAll: false });
  });
});

test('hashes are shortened to their first ten and last six characters', () => {
  expect(shortHash(byId(mainnet, '2.4').anchor!.hash)).toBe(
    'b368bdad83…d95f52',
  );
  expect(shortHash('abc')).toBe('abc');
});

test('Read Appendix I finds the appendix by its contents name only', () => {
  const part = (label: string) => ({
    slug: label.toLowerCase().replace(/ /g, '-'),
    label,
    title: label,
    sections: [],
  });
  expect(
    appendixOneSlug({
      title: null,
      parts: [part('Appendix II'), part('Appendix I'), part('Article I')],
    }),
  ).toBe('appendix-i');
  expect(
    appendixOneSlug({ title: null, parts: [part('Appendix II')] }),
  ).toBeUndefined();
  expect(appendixOneSlug(null)).toBeUndefined();
});
