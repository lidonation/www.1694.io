import { createHash } from 'node:crypto';
import { compile } from 'html-to-text';
import { validatePeople } from './entity-people.seed';

interface PersonSource {
  personId: string;
  name: string;
  record: string;
  url: string;
  /** The role as the source words it. */
  quote: string | undefined;
  /** The profile link that the source must hold. A role has none. */
  link: string | undefined;
}
type Problem =
  | 'does not open'
  | 'does not name the person'
  | 'does not give the role'
  | 'does not give the link'
  | 'is not quoted';
type Read = (url: string) => Promise<{ status: number; body: string }>;

/** A role stands beside the name. Further away, it is more likely someone else's. */
const BESIDE = 300;
const AT_ONCE = 6;
/** Other scripts can run words together, so a letter beside a word there means nothing. */
const LETTER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]/u;

const toText = compile({
  wordwrap: false,
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((selector) => ({
      selector,
      options: { uppercase: false },
    })),
    ...['img', 'template'].map((selector) => ({ selector, format: 'skip' })),
  ],
});

function source(evidence: string) {
  // A linked source always holds an address: the file check refuses one without.
  const [url] = evidence.match(/https?:\/\/\S[^\s<>"]*/);
  return {
    url: url.replace(url.includes('(') ? /[.,;]+$/ : /[.,;)]+$/, ''),
    quote: evidence.match(/"([^"]+)"/)?.[1],
  };
}

export function sourcesOf(input: unknown): PersonSource[] {
  return validatePeople(input).people.flatMap(({ id, name, roles, links }) => [
    ...roles.map((r) => ({
      personId: id,
      name,
      record: `${r.kind} at ${r.entityId}`,
      ...source(r.evidence),
      link: undefined,
    })),
    ...(links ?? []).map((l) => ({
      personId: id,
      name,
      record: `link ${l.url}`,
      ...source(l.evidence),
      link: l.url,
    })),
  ]);
}

/** One way to write a letter or an apostrophe, whatever the page or the file uses. */
const plain = (text: string) =>
  text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** Neighbouring elements are often set apart by style alone, so each tag also ends a word. */
export const pageText = (html: string) =>
  plain(toText(html.replace(/<(?=\/?[a-z])/gi, ' <')))
    .replace(/\s+/g, ' ')
    .trim();

/** Where the words stand on their own: "CEO" is not in "Videoceo". */
function positions(text: string, words: string) {
  const sought = plain(words).toLowerCase();
  const joined = (inside: string, outside: string | undefined) =>
    LETTER.test(inside) && LETTER.test(outside ?? '');
  const found: number[] = [];
  for (
    let at = text.indexOf(sought);
    at >= 0;
    at = text.indexOf(sought, at + 1)
  )
    if (
      !joined(sought[0], text[at - 1]) &&
      !joined(sought.at(-1), text[at + sought.length])
    )
      found.push(at);
  return found;
}

function problemWith(
  { name, quote, link }: PersonSource,
  { html, text }: { html: string; text: string },
): Problem | undefined {
  const names = positions(text, name);
  if (!names.length) return 'does not name the person';
  if (link)
    return html.replaceAll('&amp;', '&').includes(link)
      ? undefined
      : 'does not give the link';
  if (!quote) return 'is not quoted';
  const roles = positions(text, quote);
  return names.some((n) => roles.some((r) => Math.abs(n - r) <= BESIDE))
    ? undefined
    : 'does not give the role';
}

/** Opens each address once. A page built by a script reads as empty, so a person opens what is reported. */
export async function checkSources(input: unknown, read: Read) {
  const sources = sourcesOf(input);
  const urls = [...new Set(sources.map((s) => s.url))];
  const pages = new Map<string, { html: string; text: string }>();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let url = urls.pop(); url; url = urls.pop()) {
        const page = await read(url).catch(() => ({ status: 0, body: '' }));
        if (page.status === 200)
          pages.set(url, {
            html: page.body,
            text: pageText(page.body).toLowerCase(),
          });
      }
    }),
  );
  return sources.flatMap((s) => {
    const page = pages.get(s.url);
    const problem = page ? problemWith(s, page) : 'does not open';
    return problem ? [{ ...s, problem }] : [];
  });
}

/** One source in five, picked by its content, so a run cannot be repeated until it looks good. */
export function sampleSources(input: unknown) {
  const key = (s: PersonSource) =>
    createHash('sha256')
      .update(`${s.personId} ${s.record} ${s.url}`)
      .digest('hex');
  const sources = sourcesOf(input).sort((a, b) => (key(a) < key(b) ? -1 : 1));
  return sources.slice(0, Math.ceil(sources.length / 5));
}
