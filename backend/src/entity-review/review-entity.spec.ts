import { describe, expect, it } from 'vitest';
import { entityInitials, reviewEntity, websiteDomain } from './review-entity';

describe('the entity beside a review item', () => {
  const stored = {
    id: 'ent_kijani',
    slug: 'kijani-labs',
    name: 'Kijani Labs',
    kind: 'company',
    managers: 2,
    logo: null,
    website: 'https://www.Kijani.example/about',
  };

  it('names the domain of the public website, without www', () => {
    expect(reviewEntity(stored)).toEqual({
      id: 'ent_kijani',
      slug: 'kijani-labs',
      name: 'Kijani Labs',
      kind: 'company',
      managers: 2,
      initials: 'KL',
      logo: null,
      domain: 'kijani.example',
    });
    expect(websiteDomain(null)).toBeNull();
    expect(websiteDomain('not a url')).toBeNull();
  });

  it('draws initials as the public tile does', () => {
    expect(entityInitials('Open Ledger Tools')).toBe('OL');
    expect(entityInitials('intersect')).toBe('IN');
    expect(entityInitials('Ñandú & Co.')).toBe('ÑC');
    expect(entityInitials('')).toBe('');
  });

  it('shows a logo only when it is a valid published logo', () => {
    const uploaded = {
      light: '/entity-logos/0b7c9a62-4a0e-4d1e-9b84-3f1f9d3c2a10',
      dark: '/entity-logos/0b7c9a62-4a0e-4d1e-9b84-3f1f9d3c2a10',
      icon: '/entity-logos/0b7c9a62-4a0e-4d1e-9b84-3f1f9d3c2a10',
      sources: ['https://kijani.example'],
      fetchedAt: '2026-12-01',
      permission: 'From the entity',
      lightTreatment: 'As supplied',
      darkTreatment: 'As supplied',
    };
    expect(reviewEntity({ ...stored, logo: uploaded }).logo).toEqual({
      light: uploaded.light,
      dark: uploaded.dark,
      icon: uploaded.icon,
    });
    expect(reviewEntity({ ...stored, logo: { light: 5 } }).logo).toBeNull();
  });
});
