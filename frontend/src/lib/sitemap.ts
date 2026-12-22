import { z } from 'zod';
import { urls } from '@/constants/urls';

export function sitemapRequestEligible(
  request: Request,
  origin: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const configured = new URL(origin);
  const incoming = new URL(request.url);
  const host = request.headers.get('host') ?? incoming.host;
  const protocol =
    request.headers.get('x-forwarded-proto') ?? incoming.protocol.slice(0, -1);
  return (
    env.NEXT_PUBLIC_NETWORK_ID === '1' &&
    host === configured.host &&
    protocol === 'https'
  );
}

const escape = (url: string) =>
  url.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char]!,
  );

const document = (root: 'urlset' | 'sitemapindex', body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</${root}>\n`;

export const sitemapXml = (addresses: readonly string[]) =>
  document(
    'urlset',
    addresses.map((url) => `<url><loc>${escape(url)}</loc></url>`).join(''),
  );

const indexBody = z.object({
  files: z.array(z.object({ name: z.string(), builtAt: z.string() })),
});
const fileBody = z.object({ paths: z.array(z.string().startsWith('/')) });

/** The copy the queue saved. Null when there is no such file. */
async function saved<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/${path}`,
    { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Sitemap read ${response.status}`);
  return schema.parse(await response.json());
}

export async function sitemapIndex(origin: string): Promise<string> {
  const body = await saved('sitemaps', indexBody);
  // Nothing built yet is a retryable fault, never an empty sitemap.
  if (!body?.files.length) throw new Error('No sitemap has been built');
  return document(
    'sitemapindex',
    body.files
      .map(
        (file) =>
          `<sitemap><loc>${escape(`${origin}/sitemaps/${file.name}.xml`)}</loc><lastmod>${escape(file.builtAt)}</lastmod></sitemap>`,
      )
      .join(''),
  );
}

export async function sitemapFile(
  origin: string,
  file: string,
): Promise<string | null> {
  const name = /^([a-z-]+-\d+)\.xml$/.exec(file)?.[1];
  if (!name) return null;
  const body = await saved(`sitemaps/${name}`, fileBody);
  return body && sitemapXml(body.paths.map((path) => `${origin}${path}`));
}
