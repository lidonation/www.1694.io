import { describe, expect, it } from 'vitest';
import {
  editEntityDetailsSchema,
  decideEntityDetailsSchema,
} from './entity-details.contract';

describe('entity detail edit contract', () => {
  it('preserves description as written and bounds it', () => {
    expect(
      editEntityDetailsSchema.parse({ description: '  Original\nwords  ' })
        .description,
    ).toBe('  Original\nwords  ');
    expect(
      editEntityDetailsSchema.safeParse({ description: 'a'.repeat(280) })
        .success,
    ).toBe(true);
    expect(
      editEntityDetailsSchema.safeParse({ description: 'a'.repeat(281) })
        .success,
    ).toBe(false);
  });
  it('requires HTTPS and exact social hosts, never credentials', () => {
    for (const [field, host] of [
      ['x', 'x.com'],
      ['github', 'github.com'],
      ['cardano_forum', 'forum.cardano.org'],
    ]) {
      expect(
        editEntityDetailsSchema.safeParse({ [field]: `https://${host}/person` })
          .success,
      ).toBe(true);
      for (const url of [
        `http://${host}/p`,
        `https://${host}.evil.org/p`,
        `https://evil.org/${host}`,
        `https://user:pass@${host}/p`,
      ])
        expect(
          editEntityDetailsSchema.safeParse({ [field]: url }).success,
        ).toBe(false);
    }
    expect(
      editEntityDetailsSchema.safeParse({ website: 'javascript:alert(1)' })
        .success,
    ).toBe(false);
  });
  it('strips supplied identities and accepts only explicit consent', () => {
    expect(
      editEntityDetailsSchema.parse({ name: 'New', stakeKey: 'forged' }),
    ).toEqual({ name: 'New' });
    expect(
      editEntityDetailsSchema.safeParse({ logoRights: 'false' }).success,
    ).toBe(false);
    expect(
      editEntityDetailsSchema.parse({ logoRights: 'true' }).logoRights,
    ).toBe(true);
  });
  it('requires a refusal reason, preserving the manager-facing text', () => {
    const id = '00000000-0000-4000-8000-00000000000a';
    expect(
      decideEntityDetailsSchema.safeParse({
        changes: [{ id, decision: 'refuse', reason: '  ' }],
      }).success,
    ).toBe(false);
    expect(
      decideEntityDetailsSchema.parse({
        changes: [{ id, decision: 'refuse', reason: 'Use the official name' }],
      }).changes,
    ).toEqual([{ id, decision: 'refuse', reason: 'Use the official name' }]);
  });
  it('takes every decision on an entity once, with a reason for each refusal', () => {
    const [a, b, c] = [
      '00000000-0000-4000-8000-00000000000a',
      '00000000-0000-4000-8000-00000000000b',
      '00000000-0000-4000-8000-00000000000c',
    ];
    expect(
      decideEntityDetailsSchema.parse({
        changes: [
          { id: a, decision: 'approve' },
          { id: b, decision: 'approve', reason: 'ignored' },
          { id: c, decision: 'refuse', reason: 'Not the official name' },
        ],
      }),
    ).toEqual({
      changes: [
        { id: a, decision: 'approve' },
        { id: b, decision: 'approve' },
        { id: c, decision: 'refuse', reason: 'Not the official name' },
      ],
    });
    for (const changes of [
      [],
      [{ id: a, decision: 'refuse', reason: ' ' }],
      [{ id: a, decision: 'decline', reason: 'old word' }],
      [
        { id: a, decision: 'approve' },
        { id: a, decision: 'approve' },
      ],
      [{ id: 'not-a-uuid', decision: 'approve' }],
    ])
      expect(decideEntityDetailsSchema.safeParse({ changes }).success).toBe(
        false,
      );
  });
});
