import { carriers, workstreams, type WorkstreamsContent } from './content';
import { editorialParser } from './schema.mjs';

const parseContent = editorialParser(carriers, workstreams);

let validated:
  { url: string; tag: string; content: WorkstreamsContent } | undefined;

export async function loadPublishedWorkstreams(): Promise<WorkstreamsContent> {
  const origin = process.env.WORKSTREAMS_CMS_ORIGIN;
  if (!origin) return workstreams;

  try {
    const url = new URL('/workstreams/published', origin).href;
    const previous = validated?.url === url ? validated : undefined;
    // Revalidate this projection only. Never follow a redirect, forward user
    // credentials, or cache a failed/invalid response in Next's data cache.
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
      headers: previous ? { 'If-None-Match': previous.tag } : undefined,
    });
    if (response.status === 304 && previous) return previous.content;
    if (response.status !== 200) return workstreams;
    const content = parseContent(await response.json());
    const tag = response.headers.get('etag');
    if (tag) validated = { url, tag, content };
    return content;
  } catch {
    return workstreams;
  }
}
