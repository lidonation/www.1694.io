'use client';
import { EntityProfile } from '@/components/entities/EntityProfile';

export default function EntityProfileLoading() {
  return (
    <EntityProfile
      slug=""
      result={{ status: 'failed' }}
      loading
      onRetry={() => {}}
    />
  );
}
