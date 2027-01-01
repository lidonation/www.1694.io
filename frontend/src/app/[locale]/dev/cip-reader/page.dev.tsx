import { TreasuryApproval } from '@/components/learn/TreasuryApproval';
import { OngoingWorkstreams } from '@/components/learn/OngoingWorkstreams';
import { workstreams, carriers } from '@/lib/workstreams/content';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import CipReader from '@/components/1694.io/CipReader';
import { parseCip } from '@/lib/cip1694/markdown';
import type { CipReaderState } from '@/lib/cip1694/types';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

export default async function ReaderPreview({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state: requested } = await searchParams;
  let state: CipReaderState | { kind: 'loading' };
  if (requested === 'loading' || requested === 'error')
    state = { kind: requested };
  else {
    const fixture = await readFile(
      join(process.cwd(), 'src/tests/fixtures/cip1694.md'),
      'utf8',
    );
    const document = {
      ...parseCip(fixture),
      commit: 'a'.repeat(40),
      changedAt: '2026-11-01T12:00:00Z',
      fetchedAt: '2026-11-26T17:00:00Z',
    };
    document.markdown += '\n\n```text\n' + 'long-code-'.repeat(150) + '\n```\n';
    state = { kind: 'ready', document, stale: requested === 'stale' };
  }
  return (
    <CipReader
      state={state}
      treasury={<TreasuryApproval />}
      workstreams={
        <OngoingWorkstreams content={workstreams} carriers={carriers} />
      }
    />
  );
}
