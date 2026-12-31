'use client';
import { useSearchParams } from 'next/navigation';
import { parseEntityDirectory } from '@/lib/entityDirectory';
import { EntityDirectory } from './EntityDirectory';
export function EntityDirectoryLoading() {
  const { view } = parseEntityDirectory(
    new URLSearchParams(useSearchParams().toString()),
  ).state;
  return (
    <EntityDirectory
      state={{ view, q: '', page: 1 }}
      loading
      failed={false}
      onChange={() => {}}
      retry={() => {}}
    />
  );
}
