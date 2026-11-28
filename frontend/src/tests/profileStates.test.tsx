import { describe, expect, it } from 'vitest';
import {
  profileKind,
  profileMetadataState,
} from '@/components/profiles/profileStates';

describe('profile metadata contract', () => {
  it('keeps loading, absence, malformed and transient failure separate', () => {
    expect(profileMetadataState({ loading: true })).toEqual({
      kind: 'loading',
    });
    expect(profileMetadataState({ loading: false, metadata: null })).toEqual({
      kind: 'absent',
    });
    for (const metadata of [{}, { body: [] }, { body: 'bad' }, 'broken'])
      expect(profileMetadataState({ loading: false, metadata })).toEqual({
        kind: 'malformed',
      });
    expect(
      profileMetadataState({ loading: false, error: new Error('network') }),
    ).toEqual({ kind: 'failed', retryable: true });
    expect(
      profileMetadataState({
        loading: false,
        error: { response: { status: 422 } },
      }),
    ).toEqual({ kind: 'malformed' });
  });
});

it('classifies malformed references without rejecting unknown null fields', () => {
  expect(
    profileMetadataState({
      loading: false,
      metadata: { body: { references: 'bad' } },
    }),
  ).toEqual({ kind: 'malformed' });
  expect(
    profileMetadataState({
      loading: false,
      metadata: { body: { custom: null } },
    }).kind,
  ).toBe('present');
});

it.each([
  ['drep', 'false', 'drep'],
  ['drep', 'true', 'scripted'],
  ['scripted', null, 'scripted'],
  ['voting_option', null, 'automatic'],
] as const)(
  'uses kind and explicit script truth, not string truthiness: %s %s',
  (type, has_script, expected) => {
    expect(profileKind({ view: 'drep1test', type, has_script })).toBe(expected);
  },
);
