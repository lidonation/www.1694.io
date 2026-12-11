import { notFound } from 'next/navigation';

// Non-streaming generation preserves the HTTP 404 as well as the locale shell.
export const dynamic = 'force-static';

export default function UnknownLocalePage() {
  notFound();
}
