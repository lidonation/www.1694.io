/**
 * Deployment-specific public settings served in the HTML document (#735).
 *
 * Values inlined into `/_next/static/chunks/*` live in files whose names never
 * change and which browsers and Cloudflare cache as immutable for a year, so a
 * redeploy with a new value never reaches visitors who already hold a chunk.
 * The server reads these settings at request time and the root layout
 * serialises them into the (uncached) document, where the client reads them.
 *
 * Neither the env key literals nor `process.env.<key>` may appear here or in
 * any module the browser loads: the build inlines the latter, and the
 * entrypoint rewrites quoted key names, which would bake a value into a
 * static chunk. The entrypoint refuses to start if that ever happens.
 */
const ENV_SUFFIX = {
  adaHandles: 'ADA_HANDLE_ENABLED',
  apiBase: 'BASE_URL_API',
  buildNumber: 'BUILD_NUMBER',
  govToolApi: 'BASE_URL_GOVTOOL_API',
  ipfsGateway: 'IPFS_GATEWAY',
  pdfApi: 'PDF_BASE_URL',
  releaseVersion: 'RELEASE_VERSION',
} as const;

export type DocumentPublicEnvName = keyof typeof ENV_SUFFIX;
export type DocumentPublicEnv = Partial<Record<DocumentPublicEnvName, string>>;

export const DOCUMENT_PUBLIC_ENV_NAMES = Object.keys(
  ENV_SUFFIX,
) as DocumentPublicEnvName[];

export const DOCUMENT_PUBLIC_ENV_GLOBAL = '__1694_PUBLIC_ENV__';

const ENV_PREFIX = 'NEXT_PUBLIC_';

declare global {
  interface Window {
    [DOCUMENT_PUBLIC_ENV_GLOBAL]?: DocumentPublicEnv;
  }
}

/** Server env by computed key, which the bundler cannot inline. */
function serverEnv(name: DocumentPublicEnvName): string {
  const env: Record<string, string | undefined> =
    typeof process === 'undefined' ? {} : process.env;
  return env[ENV_PREFIX + ENV_SUFFIX[name]] ?? '';
}

/** One public setting: the document copy in the browser, the env on the server. */
export function readPublicEnv(name: DocumentPublicEnvName): string {
  // Without a document config (server, tests, a page served before #735)
  // fall back to the env; a real browser bundle has no such env to read.
  const served =
    typeof window === 'undefined'
      ? undefined
      : window[DOCUMENT_PUBLIC_ENV_GLOBAL];
  return served ? (served[name] ?? '') : serverEnv(name);
}

/** Server only: the settings the root layout serialises for this request. */
export function documentPublicEnv(): DocumentPublicEnv {
  return Object.fromEntries(
    DOCUMENT_PUBLIC_ENV_NAMES.flatMap((name) => {
      const value = serverEnv(name);
      return value ? [[name, value]] : [];
    }),
  );
}

/** Inline script body; `<` is escaped so a value can never close the tag. */
export function documentPublicEnvScript(env: DocumentPublicEnv): string {
  return `window.${DOCUMENT_PUBLIC_ENV_GLOBAL}=${JSON.stringify(env).replace(/</g, '\\u003c')};`;
}
