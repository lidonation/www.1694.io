import { describe, it, expect } from 'vitest';
import content from '../../../content/workstreams.en.json';
import groups from '../../../content/groups.json';
import {
  parseWorkstreams,
  sectionNames,
  statusKinds,
} from '@/lib/workstreams/schema.mjs';

const copy = () => structuredClone(content);
describe('editable workstreams content', () => {
  it('retains the seven design groups and the baseline plus fifteen sourced additions', () => {
    const result = parseWorkstreams(content, groups);
    expect(result.sections.map((s) => s.heading)).toEqual(sectionNames);
    expect(result.sections.flatMap((s) => s.items)).toHaveLength(42);
    expect(result.sections[0].items[0].workstream).toBe('Interim Constitution');
    expect(statusKinds).toMatchObject({
      'In force': 'success',
      Enacted: 'success',
      Expired: 'neutral',
      Open: 'info',
      'Not found': 'warning',
    });
  });
  it.each(['group', 'source', 'checked', 'status'] as const)(
    'rejects an absent %s',
    (field) => {
      const value = copy();
      delete value.sections[0].items[0][field];
      expect(() => parseWorkstreams(value, groups)).toThrow();
    },
  );
  it.each([
    { status: 'Unknown' },
    { source: [] },
    { group: 'missing-group' },
    { group: { name: 'No address' } },
    { checked: '2026-02-30' },
    { source: [{ label: 'Unsafe', url: 'javascript:alert(1)' }] },
    { checked: '2099-01-01' },
  ])('rejects invalid editorial data: %j', (change) => {
    const value = copy();
    Object.assign(value.sections[0].items[0], change);
    expect(() => parseWorkstreams(value, groups)).toThrow();
  });
  it('accepts an independent carrier with a name and address, without inventing a group record', () => {
    const value = copy();
    value.sections[0].items[0].group = {
      name: 'Independent group',
      address: 'https://example.com/',
    };
    expect(parseWorkstreams(value, groups).sections[0].items[0].group).toEqual(
      value.sections[0].items[0].group,
    );
  });
  it('rejects reordered groups and duplicated registry identities', () => {
    const value = copy();
    value.sections.reverse();
    expect(() => parseWorkstreams(value, groups)).toThrow();
    expect(() => parseWorkstreams(content, [...groups, groups[0]])).toThrow();
  });
});
