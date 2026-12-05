import { describe, expect, test } from 'vitest';
import {
  detailStates,
  detailsFormValues,
  detailsPatch,
  entityDetailsSchema,
  hasDetailChanges,
  logoIssue,
  saveOutcome,
  validateDetails,
  type EntityDetails,
} from '@/lib/entityDetails';

const details: EntityDetails = entityDetailsSchema.parse({
  published: [
    {
      field: 'name',
      value: 'Kijani Labs',
      source: 'public_record',
      recordedOn: '2026-11-19',
    },
    {
      field: 'website',
      value: 'https://kijanilabs.example',
      source: 'public_record',
      recordedOn: '2026-11-19',
    },
    {
      field: 'description',
      value: 'We build tools.',
      source: 'entity',
      recordedOn: '2026-12-01',
    },
    {
      field: 'x',
      value: 'https://x.com/kijanilabs',
      source: 'entity',
      recordedOn: '2026-12-01',
    },
  ],
  changes: [
    {
      id: 'n2',
      entityId: 'e',
      field: 'name',
      oldValue: 'Kijani Labs',
      newValue: 'Kijani Labs Ltd',
      submittedAt: '2026-12-02T10:00:00Z',
      state: 'pending',
      decidedAt: null,
      reason: null,
    },
    {
      id: 'n1',
      entityId: 'e',
      field: 'name',
      oldValue: 'Kijani Labs',
      newValue: 'Kijani',
      submittedAt: '2026-12-01T10:00:00Z',
      state: 'superseded',
      decidedAt: '2026-12-02T10:00:00Z',
      reason: null,
    },
    {
      id: 'w1',
      entityId: 'e',
      field: 'website',
      oldValue: 'https://kijanilabs.example',
      newValue: 'https://kijani.example',
      submittedAt: '2026-11-30T10:00:00Z',
      state: 'declined',
      decidedAt: '2026-12-01T10:00:00Z',
      reason: 'Cannot confirm.',
    },
  ],
});
const states = detailStates(details);
const baseline = detailsFormValues(states);

describe('the manager read', () => {
  test('opens each field on the value waiting, else the public one, and keeps the newest refusal', () => {
    expect(baseline).toMatchObject({
      name: 'Kijani Labs Ltd',
      website: 'https://kijanilabs.example',
      description: 'We build tools.',
      github: '',
      logo: null,
      logoRights: false,
    });
    expect(states.name.pending?.id).toBe('n2');
    expect(states.name.published).toBe('Kijani Labs');
    expect(states.website).toMatchObject({
      pending: null,
      declined: { reason: 'Cannot confirm.' },
    });
    expect(hasDetailChanges(baseline, baseline)).toBe(false);
  });
});

describe('validation and what is sent', () => {
  test('280 characters may be saved; the 281st is refused, never cut', () => {
    const at = { ...baseline, description: 'a'.repeat(280) };
    expect(validateDetails(at, baseline)).toEqual({});
    const over = { ...baseline, description: 'a'.repeat(281) };
    expect(validateDetails(over, baseline)).toEqual({ description: 'tooLong' });
    expect(detailsPatch(over, baseline).description).toHaveLength(281);
  });
  test('counts characters as the API does, across random text (seeded)', () => {
    let seed = 515;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    const alphabet = ['a', 'é', 'ñ', '日', '😀', ' ', '\n'];
    for (let run = 0; run < 200; run++) {
      let text = 'x';
      const size = next() % 320;
      for (let i = 0; i < size; i++) text += alphabet[next() % alphabet.length];
      const errors = validateDetails(
        { ...baseline, description: text },
        baseline,
      );
      expect(errors.description === 'tooLong', text).toBe(text.length > 280);
    }
  });
  test('a description is sent exactly as written; links lose outer spaces', () => {
    const form = {
      ...baseline,
      description: '  Line one\nline two  ',
      github: ' https://github.com/kijani ',
    };
    expect(detailsPatch(form, baseline)).toEqual({
      description: '  Line one\nline two  ',
      github: 'https://github.com/kijani',
    });
  });
  test('emptying a field that has a value is refused with its own message', () => {
    expect(
      validateDetails(
        { ...baseline, name: ' ', x: '', description: '' },
        baseline,
      ),
    ).toEqual({
      name: 'required',
      x: 'cannotClear',
      description: 'cannotClear',
    });
  });
  test('links need https and, for X, GitHub and the forum, their own site', () => {
    expect(
      validateDetails(
        {
          ...baseline,
          website: 'kijanilabs.example',
          x: 'https://x.com.evil.example/k',
          github: 'http://github.com/k',
          cardano_forum: 'https://forum.cardano.org/u/kijani',
        },
        baseline,
      ),
    ).toEqual({ website: 'https', x: 'host', github: 'https' });
    expect(
      validateDetails(
        { ...baseline, website: 'https://user:pw@kijani.example' },
        baseline,
      ),
    ).toEqual({ website: 'https' });
  });
  test('a logo is not sent without the rights statement', () => {
    const logo = new File(['png'], 'logo.png', { type: 'image/png' });
    expect(validateDetails({ ...baseline, logo }, baseline)).toEqual({
      logo: 'logoRights',
    });
    expect(
      validateDetails({ ...baseline, logo, logoRights: true }, baseline),
    ).toEqual({});
    expect(
      validateDetails(
        { ...baseline, logo, logoRights: true },
        baseline,
        'logoSmall',
      ),
    ).toEqual({ logo: 'logoSmall' });
  });
});

describe('the save outcome', () => {
  test('says what shows now, what waits and which waiting change was withdrawn', () => {
    expect(
      saveOutcome(
        {
          description: 'New',
          x: 'https://x.com/k',
          website: 'https://new.example',
        },
        true,
        states,
      ),
    ).toEqual({
      shown: ['description', 'x'],
      waiting: ['logo', 'website'],
      withdrawn: [],
    });
    expect(saveOutcome({ name: 'Kijani Labs' }, false, states)).toEqual({
      shown: [],
      waiting: [],
      withdrawn: ['name'],
    });
  });
});

const png = (width: number, height: number, extra = 0) => {
  const bytes = new Uint8Array(24 + extra);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new Blob([bytes], { type: 'image/png' });
};
describe('the logo file', () => {
  test('is read from its own header: PNG, at least 256 px, at most 1 MB', async () => {
    expect(await logoIssue(png(256, 256))).toBeNull();
    expect(await logoIssue(png(255, 512))).toBe('logoSmall');
    expect(await logoIssue(png(5000, 5000))).toBe('logoLarge');
    expect(await logoIssue(png(512, 512, 1_000_000))).toBe('logoSize');
    expect(await logoIssue(new Blob(['<svg/>'], { type: 'image/png' }))).toBe(
      'logoType',
    );
  });
});
