import { urls } from '@/constants/urls';
import { bech32 } from 'bech32';
import { isLocale } from '@/constants/locales';
import { isVotingOptionView } from '@/lib/drepDisplay';
import {
  drepSiblingRoutes,
  profileTabPath,
  type ProfileTab,
} from '@/lib/profileTabs';

/**
 * The CIP-105 lookup ID for a profile path segment, or null when it is not a
 * DRep credential. Script credentials keep their `drep_script` prefix so an
 * upstream lookup never reads a script hash as a key hash.
 */
export function profileLookupId(id: string): string | null {
  if (isVotingOptionView(id)) return id;
  try {
    const decoded = /^[a-f0-9]{56}$/i.test(id)
      ? { prefix: 'drep', bytes: Array.from(Buffer.from(id, 'hex')) }
      : (() => {
          const d = bech32.decode(id, 200);
          return { prefix: d.prefix, bytes: bech32.fromWords(d.words) };
        })();
    if (!['drep', 'drep_script'].includes(decoded.prefix)) return null;
    const header =
      decoded.bytes.length === 29 && [0x22, 0x23].includes(decoded.bytes[0])
        ? decoded.bytes[0]
        : null;
    const bytes = header === null ? decoded.bytes : decoded.bytes.slice(1);
    if (bytes.length !== 28) return null;
    const script = header === 0x23 || decoded.prefix === 'drep_script';
    return bech32.encode(
      script ? 'drep_script' : 'drep',
      bech32.toWords(bytes),
      200,
    );
  } catch {
    return null;
  }
}

/**
 * The canonical path of a profile tab. Lists link to the CIP-129 form of an ID,
 * but every profile declares the address with the CIP-105 form.
 */
export const profileCanonicalPath = (id: string, tab?: ProfileTab) =>
  profileTabPath(profileLookupId(id) ?? id, tab);

function failure(status: 404 | 503): Response {
  const title = status === 404 ? 'DRep not found' : 'Profile could not load';
  const message =
    status === 404
      ? 'No DRep was found for this ID on the configured network.'
      : 'The profile service is temporarily unavailable. Please try again.';
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · 1694.io</title></head><body><main><h1>${title}</h1><p>${message}</p><a href="/en/dreps/list">Browse DReps</a></main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        ...(status === 503 ? { 'Retry-After': '30' } : {}),
      },
    },
  );
}

/** The 28-byte credential hash of a profile ID, for comparing aliases. */
function credentialHash(id: unknown): string | null {
  const lookup = typeof id === 'string' ? profileLookupId(id) : null;
  if (!lookup || isVotingOptionView(lookup)) return lookup;
  const { words } = bech32.decode(lookup, 200);
  return Buffer.from(bech32.fromWords(words)).toString('hex');
}

/**
 * Pre-render status for a public profile path. `lookup: false` keeps the
 * offline checks (invalid ID, automatic-tab redirect) but skips the upstream
 * existence read, for client navigations and prefetches that never surface
 * an HTTP status to a reader or crawler.
 */
export async function profileRouteResponse(
  url: URL,
  { lookup = true }: { lookup?: boolean } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  if (
    !isLocale(parts[0]) ||
    parts[1] !== 'dreps' ||
    !parts[2] ||
    drepSiblingRoutes.includes(parts[2])
  )
    return null;
  if (parts.length === 5 && parts[3] === 'notes') return null;
  const id = profileLookupId(parts[2]);
  if (!id) return failure(404);
  if (isVotingOptionView(id) && ['votes', 'notes'].includes(parts[3])) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: new URL(`/${parts[0]}/dreps/${parts[2]}`, url).href,
        'Cache-Control': 'private, no-store',
      },
    });
  }
  if (!lookup) return null;
  const base = urls.baseServerUrl.replace(/\/$/, '');
  if (!base) return failure(503);
  try {
    const result = await fetch(
      `${base}/dreps/${encodeURIComponent(id)}/voter`,
      {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    );
    if (result.status === 404) return failure(404);
    // A slow or overloaded backend is not a missing profile: let the page
    // render, since its layout falls back to a browser lookup.
    if (result.status >= 500 || result.status === 429) return null;
    if (!result.ok) return failure(503);
    const record = await result.json();
    if (credentialHash(record?.view) !== credentialHash(id))
      return failure(503);
    return null;
  } catch {
    // Timeout or network failure: render and let the page degrade.
    return null;
  }
}
