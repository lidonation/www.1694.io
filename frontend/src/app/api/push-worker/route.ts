import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { offlinePage } from '@/lib/offlinePage';
import { workerRules } from '@/lib/offline/rules';
import { documentPublicEnv } from '@/lib/publicEnv';

export const dynamic = 'force-dynamic';

let worker: Promise<string> | undefined;

/** Browsers offer an update when these bytes change, so they follow the release. */
async function buildWorker() {
  const [source, page] = await Promise.all([
    readFile(path.join(process.cwd(), 'public/push-worker.js'), 'utf8'),
    offlinePage(),
  ]);
  const rules = workerRules(documentPublicEnv());
  // Holds the release version, the build number, and every setting that the
  // container fills into build files.
  const settings = Object.entries(process.env)
    .filter(([key]) => key.startsWith('NEXT_PUBLIC_'))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const version = createHash('sha256')
    .update(JSON.stringify([source, page, rules, settings]))
    .digest('hex')
    .slice(0, 16);
  return source
    .replace("'__WORKER_VERSION__'", () => JSON.stringify(version))
    .replace("'__OFFLINE_PAGE__'", () => JSON.stringify(page))
    .replace("'__OFFLINE_RULES__'", () => JSON.stringify(rules));
}

/** `/push-worker.js`, rewritten here by `next.config.js` (#895). */
export async function GET() {
  worker ??= buildWorker();
  try {
    return new Response(await worker, {
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        // A cached copy would hide a release from its visitors.
        'Cache-Control': 'no-store',
      },
    });
  } catch (failure) {
    worker = undefined;
    throw failure;
  }
}
