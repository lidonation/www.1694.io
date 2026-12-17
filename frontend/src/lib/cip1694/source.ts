import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { parseCip } from './markdown';
import type { CipDocument, CipReaderState } from './types';

export const CIP_REVALIDATE_SECONDS = 3600;
// A reader waits on a cold refresh; nobody waits on a background one, so it
// keeps a longer budget and a slow upstream does not flag the saved copy.
const CIP_COLD_TIMEOUT_MS = 3_000;
const CIP_BACKGROUND_TIMEOUT_MS = 10_000;
const documentSchema = z.object({
  markdown: z.string().min(1),
  title: z.string().min(1),
  status: z.string().min(1),
  created: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  changedAt: z.iso.datetime(),
  fetchedAt: z.iso.datetime(),
});
// Last good document, the in-flight refresh and whether the latest refresh failed, per directory.
const memory = new Map<string, CipDocument>();
const refreshing = new Map<string, Promise<CipDocument>>();
const failed = new Set<string>();

async function fetchDocument(
  directory: string,
  timeoutMs: number,
): Promise<CipDocument> {
  // Reuse the deadline through both requests and response bodies: the raw
  // request must not restart the clock for a reader waiting on a cold fetch.
  const options = {
    cache: 'no-store' as const,
    signal: AbortSignal.timeout(timeoutMs),
  };
  const response = await fetch(
    'https://api.github.com/repos/cardano-foundation/CIPs/commits?path=CIP-1694/README.md&per_page=1',
    options,
  );
  if (!response.ok) throw new Error('GitHub source unavailable');
  const commits = z
    .array(
      z.object({
        sha: z.string().regex(/^[a-f0-9]{40}$/),
        commit: z.object({ committer: z.object({ date: z.iso.datetime() }) }),
      }),
    )
    .min(1)
    .parse(await response.json());
  const { sha: commit, commit: metadata } = commits[0];
  const source = await fetch(
    `https://raw.githubusercontent.com/cardano-foundation/CIPs/${commit}/CIP-1694/README.md`,
    options,
  );
  if (!source.ok) throw new Error('GitHub document unavailable');
  const document = {
    ...parseCip(await source.text()),
    commit,
    changedAt: metadata.committer.date,
    fetchedAt: new Date().toISOString(),
  };
  memory.set(directory, document);
  const temporary = join(directory, `${randomUUID()}.json`);
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(temporary, JSON.stringify(document), { mode: 0o600 });
    await rename(temporary, join(directory, 'last-good.json'));
  } catch {
    console.warn(
      'CIP-1694 saved-copy storage unavailable; retaining in-process copy',
    );
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
  return document;
}

function refresh(directory: string, timeoutMs: number): Promise<CipDocument> {
  let pending = refreshing.get(directory);
  if (!pending) {
    pending = fetchDocument(directory, timeoutMs)
      .then(
        (document) => {
          failed.delete(directory);
          return document;
        },
        (error: unknown) => {
          failed.add(directory);
          throw error;
        },
      )
      .finally(() => refreshing.delete(directory));
    refreshing.set(directory, pending);
  }
  return pending;
}

async function savedDocument(
  directory: string,
): Promise<CipDocument | undefined> {
  const remembered = memory.get(directory);
  if (remembered) return remembered;
  try {
    const document = documentSchema.parse(
      JSON.parse(await readFile(join(directory, 'last-good.json'), 'utf8')),
    );
    memory.set(directory, document);
    return document;
  } catch {
    return undefined;
  }
}

/**
 * Stale-while-revalidate: a copy older than the hourly window is served while
 * one deduplicated refresh runs. The saved-copy warning appears only after a
 * refresh has actually failed, never merely because a refresh is due.
 */
export async function loadCip(
  directory = process.env.CIP1694_CACHE_DIR ??
    join(process.cwd(), '.cache', 'cip1694'),
): Promise<CipReaderState> {
  const saved = await savedDocument(directory);
  if (!saved) {
    try {
      return {
        kind: 'ready',
        document: await refresh(directory, CIP_COLD_TIMEOUT_MS),
        stale: false,
      };
    } catch {
      return { kind: 'error' };
    }
  }
  const due =
    Date.now() - Date.parse(saved.fetchedAt) > CIP_REVALIDATE_SECONDS * 1000;
  if (due) refresh(directory, CIP_BACKGROUND_TIMEOUT_MS).catch(() => {});
  return {
    kind: 'ready',
    document: saved,
    stale: due && failed.has(directory),
  };
}
