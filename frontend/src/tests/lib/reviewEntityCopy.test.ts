// @vitest-environment node
import { expect, test } from 'vitest';
import en from '../../../messages/en.json';
import { entityUndoWrites, entityWaitingLabel } from '@/lib/reviewEntityCopy';
const today = new Date('2026-12-05T12:00:00Z');
const plain = (s: string) => s.replace(/[“”]/g, '"');
test.each(['revoke', 'untie', 'remove', 'unlink'] as const)(
  '%s preview uses the canonical public Record template without exposing a manager',
  (kind) => {
    const writes = entityUndoWrites(
      kind,
      'Amina or an action or an address',
      'Open Ledger Tools',
      '  Wrong attribution  ',
      false,
      today,
    );
    const key = {
      revoke: 'link_revoked',
      untie: 'action_untied',
      remove: 'manager_removed',
      unlink: 'drep_unlinked',
    }[kind] as
      'link_revoked' | 'action_untied' | 'manager_removed' | 'drep_unlinked';
    const entry = en.entityRecord.templates[key]
      .replace(/<\/?value>/g, '')
      .replace(
        /\{(?:address|title|drepId)\}/g,
        'Amina or an action or an address',
      )
      .replace('{reason}', 'Wrong attribution');
    expect(plain(writes.record[0])).toBe(
      `5 December 2026 · ${entry} · By Lido Nation`,
    );
    if (kind === 'remove') {
      expect(writes.record[0]).not.toContain('Amina');
      expect(writes.record[0]).not.toContain('Wrong attribution');
      expect(writes.told).toHaveLength(2);
    }
  },
);
test('last removal has the last-manager template and tells nobody else', () => {
  const writes = entityUndoWrites(
    'remove',
    'Amina',
    'Open Ledger Tools',
    'Wrong attribution',
    true,
    today,
  );
  expect(writes.record).toEqual([
    `5 December 2026 · ${en.entityRecord.templates.last_manager_removed} · By Lido Nation`,
  ]);
  expect(writes.told).toHaveLength(1);
  expect(writes.told[0].words).toContain('Wrong attribution');
});
test('the Waiting column counts each queue in its own number, or shows a dash', () => {
  expect(entityWaitingLabel({ claims: 1, changes: 0, ties: 2 })).toBe(
    '1 claim · 2 ties',
  );
  expect(entityWaitingLabel({ claims: 3, changes: 1, ties: 1 })).toBe(
    '3 claims · 1 change waiting · 1 tie',
  );
  expect(entityWaitingLabel({ claims: 0, changes: 2, ties: 0 })).toBe(
    '2 changes waiting',
  );
  expect(entityWaitingLabel({ claims: 0, changes: 0, ties: 0 })).toBe('—');
});
