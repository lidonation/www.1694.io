import { Lexer, type Token, type Tokens } from 'marked';
import type {
  ConstitutionBlock,
  ConstitutionPart,
  ConstitutionSection,
  ConstitutionText,
} from './constitution.types';

const partHeading =
  /^(?:PREAMBLE|DEFINED TERMS|INTRODUCTORY NOTES|ARTICLE\b|APPENDIX\b)/i;
const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decode(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi,
    (match, dec?: string, hex?: string, name?: string) => {
      const point = dec ? Number(dec) : hex ? parseInt(hex, 16) : Number.NaN;
      if (Number.isInteger(point) && point > 0 && point <= 0x10ffff)
        return String.fromCodePoint(point);
      return (name && entities[name.toLowerCase()]) ?? match;
    },
  );
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

function inline(tokens: Token[] | undefined, fallback = ''): string {
  if (!tokens) return decode(fallback);
  return tokens
    .map((token) => {
      switch (token.type) {
        case 'html':
          return '';
        case 'br':
          return ' ';
        case 'escape':
          return (token as Tokens.Escape).text;
        case 'image':
          return decode((token as Tokens.Image).text);
        default:
          return 'tokens' in token && token.tokens
            ? inline(token.tokens)
            : decode('text' in token ? String(token.text) : token.raw);
      }
    })
    .join('');
}

const plain = (token: { tokens?: Token[]; text?: string }) =>
  squash(inline(token.tokens, token.text ?? ''));

function slugify(text: string, fallback: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 60)
      .replace(/^-+|-+$/g, '') || fallback
  );
}

/** The short name a reader sees in the contents: "Article I", "Defined terms". */
function partLabel(title: string): string {
  const numbered = title.match(/^(ARTICLE|APPENDIX)\s+([IVXLC]+|\d+)\b/i);
  if (numbered)
    return `${numbered[1][0].toUpperCase()}${numbered[1].slice(1).toLowerCase()} ${numbered[2].toUpperCase()}`;
  const named = title.match(/^(PREAMBLE|DEFINED TERMS|INTRODUCTORY NOTES)\b/i);
  if (named)
    return `${named[1][0].toUpperCase()}${named[1].slice(1).toLowerCase()}`;
  return title;
}

const partSlug = (label: string) => slugify(label, 'part');

/** Section numbers make slugs that survive renamed headings across versions. */
function sectionSlug(title: string): string {
  const section = title.match(/^section\s+(\d+(?:\.\d+)*)/i);
  if (section) return `section-${section[1].replace(/\./g, '-')}`;
  const numbered = title.match(/^(\d+(?:\.\d+)*)\.?(?:\s|$)/);
  if (numbered) return numbered[1].replace(/\./g, '-');
  return slugify(title, 'section');
}

interface Heading {
  depth: number;
  text: string;
}

/**
 * Which headings open a part. The texts on chain use two heading styles, and
 * the Interim mixes them (articles one level below its appendices), so a part
 * is recognised by its name. A text with no part names splits at its
 * shallowest level, after a lone opening title.
 */
function outline(headings: Heading[]) {
  const shallowest = Math.min(
    ...headings.filter((h) => partHeading.test(h.text)).map((h) => h.depth),
  );
  // A deep heading that merely starts with "Article" is not a part.
  const isNamed = (h: Heading) =>
    partHeading.test(h.text) && h.depth <= shallowest + 1;
  const named = headings.filter(isNamed);
  const top = Math.min(...headings.map((h) => h.depth));
  const first = headings[0];
  const lone =
    first !== undefined &&
    headings.length > 1 &&
    first.depth === top &&
    headings.filter((h) => h.depth === top).length === 1;
  const fallback = lone
    ? Math.min(...headings.slice(1).map((h) => h.depth))
    : top;
  const hasTitle = named.length
    ? first !== undefined &&
      first.depth < Math.min(...named.map((h) => h.depth))
    : lone;
  return {
    title: hasTitle ? first : undefined,
    opensPart: (heading: Heading, current: number | undefined) =>
      isNamed(heading) ||
      (current !== undefined
        ? heading.depth <= current
        : !named.length && heading.depth <= fallback),
  };
}

function listBlocks(
  list: Tokens.List,
  depth: number,
  out: ConstitutionBlock[],
): void {
  list.items.forEach((item, index) => {
    const own = item.raw.match(/^\s*(\d{1,9}[.)])/)?.[1];
    const start = typeof list.start === 'number' ? list.start : 1;
    const marker = list.ordered ? (own ?? `${start + index}.`) : '•';
    const nested: Tokens.List[] = [];
    const text: string[] = [];
    for (const child of item.tokens) {
      if (child.type === 'list') nested.push(child as Tokens.List);
      else if (child.type !== 'space') text.push(blockText(child));
    }
    out.push({
      type: 'item',
      marker,
      depth,
      text: squash(text.join(' ')),
    });
    for (const child of nested) listBlocks(child, depth + 1, out);
  });
}

function blockText(token: Token): string {
  if (token.type === 'list')
    return (token as Tokens.List).items
      .map((item) => item.tokens.map(blockText).join(' '))
      .join(' ');
  if (token.type === 'code') return (token as Tokens.Code).text;
  if (token.type === 'html') return '';
  if ('tokens' in token && token.tokens) return plain(token);
  return 'text' in token ? decode(String(token.text)) : '';
}

function blocks(token: Token, out: ConstitutionBlock[]): void {
  switch (token.type) {
    case 'space':
    case 'hr':
    case 'def':
      return;
    case 'list':
      listBlocks(token as Tokens.List, 1, out);
      return;
    case 'blockquote':
      for (const child of (token as Tokens.Blockquote).tokens)
        blocks(child, out);
      return;
    case 'table': {
      const table = token as Tokens.Table;
      out.push({
        type: 'row',
        header: true,
        cells: table.header.map((cell) => plain(cell)),
      });
      for (const row of table.rows)
        out.push({
          type: 'row',
          header: false,
          cells: row.map((cell) => plain(cell)),
        });
      return;
    }
    default: {
      const text = squash(blockText(token));
      if (text) out.push({ type: 'paragraph', text });
    }
  }
}

/**
 * Parts (Preamble, Defined terms, each Article and Appendix), their sections
 * and the blocks of each section, as plain English text. A part's text before
 * its first section is its own section with no title.
 */
export function parseConstitutionText(markdown: string): ConstitutionText {
  const tokens = Lexer.lex(markdown.replace(/^\uFEFF/, ''));
  const headings = new Map<Token, Heading>();
  for (const token of tokens)
    if (token.type === 'heading')
      headings.set(token, {
        depth: (token as Tokens.Heading).depth,
        text: plain(token),
      });
  const { title, opensPart } = outline([...headings.values()]);
  const used = new Set<string>();
  const unique = (slug: string) => {
    let candidate = slug;
    for (let n = 2; used.has(candidate); n++) candidate = `${slug}-${n}`;
    used.add(candidate);
    return candidate;
  };
  const parts: ConstitutionPart[] = [];
  let part: ConstitutionPart | undefined;
  let depth: number | undefined;
  let section: ConstitutionSection | undefined;

  const openPart = (heading: string | null) => {
    const label = heading === null ? 'Text' : partLabel(heading);
    part = {
      slug: unique(partSlug(label)),
      label,
      title: heading,
      sections: [],
    };
    parts.push(part);
    section = undefined;
    return part;
  };
  const openSection = (heading: string | null) => {
    const owner = part ?? openPart(null);
    section = {
      slug: unique(
        `${owner.slug}-${heading === null ? 'intro' : sectionSlug(heading)}`,
      ),
      title: heading,
      blocks: [],
    };
    owner.sections.push(section);
    return section;
  };

  for (const token of tokens) {
    const heading = headings.get(token);
    if (heading) {
      if (heading === title) continue;
      if (opensPart(heading, depth)) {
        openPart(heading.text);
        depth = heading.depth;
      } else if (depth === undefined || heading.depth === depth + 1) {
        openSection(heading.text);
      } else {
        (section ?? openSection(null)).blocks.push({
          type: 'heading',
          level: heading.depth - depth - 1,
          text: heading.text,
        });
      }
      continue;
    }
    const found: ConstitutionBlock[] = [];
    blocks(token, found);
    if (found.length) (section ?? openSection(null)).blocks.push(...found);
  }
  return { title: title?.text ?? null, parts };
}

/** Text that is not UTF-8, or is binary, is kept and checked but not parsed. */
export function constitutionMarkdown(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\u0000') ? null : text;
  } catch {
    return null;
  }
}
