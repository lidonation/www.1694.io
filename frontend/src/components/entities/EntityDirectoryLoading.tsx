'use client';
import { EntityDirectory } from './EntityDirectory';
export function EntityDirectoryLoading() {
  return (
    <EntityDirectory
      state={{ q: '', page: 1 }}
      loading
      failed={false}
      onChange={() => {}}
      retry={() => {}}
    />
  );
}
