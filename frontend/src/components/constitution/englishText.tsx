import type { ReactNode } from 'react';

/** Rich-text tag for version names and headings, which stay English in every locale. */
export function englishText(chunks: ReactNode) {
  return <span lang="en">{chunks}</span>;
}
