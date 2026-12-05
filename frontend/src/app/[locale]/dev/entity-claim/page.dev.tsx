'use client';
import { EntityClaimClient } from '@/components/entities/EntityClaimClient';
import { entityProfileSchema } from '@/lib/entityProfile';
import fixture from '../../../../../cypress/fixtures/entity-profile.json';
export default function EntityClaimVerification() {
  const value = entityProfileSchema.parse(fixture);
  value.identity.status.value = 'unclaimed';
  value.identity.links = [
    {
      kind: 'website',
      value: 'https://example.org',
      source: 'public_record',
      recordedOn: '2026-12-02',
    },
  ];
  return (
    <EntityClaimClient slug={value.slug} seed={{ status: 'found', value }} />
  );
}
