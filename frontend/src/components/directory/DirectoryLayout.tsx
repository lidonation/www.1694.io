'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { DirectoryMatchProvider } from '@/components/directory/DirectoryMatchProvider';
import { parseDirectoryState } from '@/lib/directory';

export default function DirectoryLayout({ children }: { children: ReactNode }) {
  const search = useSearchParams();
  const state = parseDirectoryState(
    Object.fromEntries(
      [...new Set(search.keys())].map((key) => [key, search.get(key)!]),
    ),
    true,
  );
  return (
    <DirectoryMatchProvider state={state}>
      <DirectoryFrame>{children}</DirectoryFrame>
    </DirectoryMatchProvider>
  );
}
