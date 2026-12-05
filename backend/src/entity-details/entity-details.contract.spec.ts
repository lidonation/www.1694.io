import { describe, expect, it } from 'vitest';
import {
  editEntityDetailsSchema,
  decideEntityDetailSchema,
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
    expect(
      decideEntityDetailSchema.safeParse({ decision: 'decline', reason: '  ' })
        .success,
    ).toBe(false);
    expect(
      decideEntityDetailSchema.parse({
        decision: 'decline',
        reason: 'Use the official name',
      }),
    ).toEqual({ decision: 'decline', reason: 'Use the official name' });
  });
});
