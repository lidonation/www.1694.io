import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { rememberLast } from '@/lib/rememberLast';
import type { CipDocument, CipHeading } from './types';

/** The reader's visible title and current breadcrumb label. */
export const CIP_NAME = 'CIP-1694';

export const CIP_SOURCE =
  'https://github.com/cardano-foundation/CIPs/blob/master/CIP-1694/README.md';

export function createHeadingId() {
  const used = new Set<string>();
  return (text: string) => {
    const base =
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_\- ]/gu, '')
        .replace(/ /g, '-') || 'section';
    let id = base;
    let suffix = 0;
    while (used.has(id)) id = `${base}-${++suffix}`;
    used.add(id);
    return id;
  };
}

type TextNode = {
  type?: string;
  value?: string;
  alt?: string;
  children?: TextNode[];
};
export function nodeText(node: TextNode): string {
  if (node.children) return node.children.map(nodeText).join('');
  if (node.type === 'html') return '';
  return node.value ?? node.alt ?? '';
}

type HeadingNode = TextNode & { depth?: number };
const parser = unified().use(remarkParse).use(remarkGfm);

/**
 * Headings exactly as CipMarkdown renders them: the same remark parse, ids and
 * depth (source h1s are rendered as h2s), so contents links always resolve.
 */
export const getHeadings = rememberLast((markdown: string): CipHeading[] => {
  const slug = createHeadingId();
  const headings: CipHeading[] = [];
  const visit = (node: HeadingNode) => {
    if (node.type === 'heading') {
      const text = nodeText(node);
      headings.push({
        id: slug(text),
        text,
        depth: Math.max(node.depth ?? 2, 2),
      });
      return;
    }
    node.children?.forEach(visit);
  };
  visit(parser.parse(markdown) as HeadingNode);
  return headings;
});

export function contentsHeadings(headings: CipHeading[]) {
  let specification = false;
  return headings.filter((heading) => {
    if (heading.depth === 2)
      specification = heading.text.toLowerCase() === 'specification';
    return heading.depth === 2 || (specification && heading.depth === 3);
  });
}

export function parseCip(
  source: string,
): Pick<CipDocument, 'markdown' | 'title' | 'status' | 'created'> {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) throw new Error('Invalid CIP front matter');
  const field = (name: string) =>
    match[1].match(new RegExp(`^${name}: (.+)$`, 'm'))?.[1]?.trim();
  const title = field('Title');
  const status = field('Status');
  const created = field('Created');
  const markdown = match[2].trim();
  if (
    field('CIP') !== '1694' ||
    !title ||
    !status ||
    !created ||
    !/^\d{4}-\d{2}-\d{2}$/.test(created) ||
    !getHeadings(markdown).some((h) => h.depth === 2)
  )
    throw new Error('Invalid CIP document');
  return { markdown, title, status, created };
}

export function sourceUrl(path: string, commit: string, image = false) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(path)) return path;
  const origin = image
    ? 'https://raw.githubusercontent.com'
    : 'https://github.com';
  const base = image
    ? `/cardano-foundation/CIPs/${commit}/CIP-1694/`
    : `/cardano-foundation/CIPs/blob/${commit}/CIP-1694/`;
  return new URL(path, origin + base).href;
}
