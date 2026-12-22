import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified, type Plugin } from 'unified';
import { urls } from '@/constants/urls';
import {
  isLegacyUploadPath,
  isUploadAddress,
  isUploadId,
  uploadPath,
  UPLOAD_DEFAULT_API_ORIGIN,
  UPLOAD_MIMES,
  type UploadReceipt,
} from '../../../backend/src/attachment/upload-contract';

const parser = unified().use(remarkParse).use(remarkGfm);
type Root = ReturnType<typeof parser.parse>;
type Node = Root['children'][number];
type Inline = Extract<Node, { type: 'paragraph' }>['children'][number];
type ListItem = Extract<Node, { type: 'list' }>['children'][number];
type Block = ListItem['children'][number];
type Heading = Extract<Node, { type: 'heading' }>;

export function httpsDestination(value: string): string | undefined {
  if (!/^https:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.href;
  } catch {
    return undefined;
  }
}

/** Where the site serves one of its own uploads; nothing for other pictures. */
export function siteUploadAddress(src: string): string | undefined {
  const base = urls.baseServerUrl || UPLOAD_DEFAULT_API_ORIGIN;
  return isUploadAddress(src, base) || isLegacyUploadPath(src)
    ? new URL(src, base).href
    : undefined;
}

type ImageResolver = (src: string) => string | undefined;

export function userMarkdownImageResolver(
  uploads?: readonly UploadReceipt[],
): ImageResolver {
  const base = httpsDestination(
    urls.baseServerUrl || UPLOAD_DEFAULT_API_ORIGIN,
  );
  const allowed = new Map<string, string>();
  if (base && Array.isArray(uploads)) {
    for (const receipt of uploads) {
      if (
        !receipt ||
        !Number.isSafeInteger(receipt.id) ||
        receipt.id < 1 ||
        typeof receipt.publicId !== 'string' ||
        !isUploadId(receipt.publicId) ||
        receipt.url !== uploadPath(receipt.publicId) ||
        !isUploadAddress(receipt.url, base) ||
        !UPLOAD_MIMES.some(
          (mime) => mime.startsWith('image/') && mime === receipt.mediaType,
        )
      )
        continue;
      const address = new URL(receipt.url, base).href;
      allowed.set(address, address);
      if (
        typeof receipt.legacyUrl === 'string' &&
        isLegacyUploadPath(receipt.legacyUrl)
      ) {
        allowed.set(new URL(receipt.legacyUrl, base).href, address);
      }
    }
  }
  return (src) => {
    if (
      !base ||
      !allowed.size ||
      (!(src.startsWith('/') && !src.startsWith('//')) &&
        !httpsDestination(src))
    )
      return;
    try {
      return allowed.get(new URL(src, base).href);
    } catch {
      return undefined;
    }
  };
}

function inlineText(node: Inline): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value;
  if (node.type === 'image') return node.alt || '';
  if (node.type === 'break') return ' ';
  if ('children' in node) return node.children.map(inlineText).join('');
  return '';
}

function restrictMarkdown(
  tree: Root,
  source: string,
  resolveImage: ImageResolver,
) {
  const headings: Heading[] = [];
  const raw = (node: Node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    return start === undefined || end === undefined
      ? ''
      : source.slice(start, end);
  };
  const literal = (node: Node) => ({ type: 'text' as const, value: raw(node) });

  function inline(node: Inline): Inline {
    switch (node.type) {
      case 'text':
      case 'break':
      case 'inlineCode':
        return node;
      case 'link':
        if (!httpsDestination(node.url))
          // An address written with escapes is only found after parsing, so it
          // has no source to quote and is shown as its own words.
          return node.position
            ? literal(node)
            : { type: 'text', value: node.children.map(inlineText).join('') };
        return { ...node, title: null, children: node.children.map(inline) };
      case 'image': {
        const url = resolveImage(node.url);
        return url ? { ...node, url, title: null } : literal(node);
      }
      case 'strong':
      case 'emphasis':
        return { ...node, children: node.children.map(inline) };
      default:
        return literal(node);
    }
  }

  function listItem(item: ListItem): ListItem {
    const children = item.children.map(block);
    const first = children[0];
    if (typeof item.checked === 'boolean' && first?.type === 'paragraph') {
      const marker = /^(?:[-+*]|\d+[.)])[ \t]+(\[[ xX]\])/.exec(raw(item))?.[1];
      if (marker) first.children.unshift({ type: 'text', value: `${marker} ` });
    }
    return { ...item, checked: null, children };
  }

  function block(node: Node): Block {
    switch (node.type) {
      case 'paragraph':
        return { ...node, children: node.children.map(inline) };
      case 'heading': {
        const heading = { ...node, children: node.children.map(inline) };
        headings.push(heading);
        return heading;
      }
      case 'list':
        return { ...node, children: node.children.map(listItem) };
      case 'blockquote':
        return { ...node, children: node.children.map(block) };
      case 'code':
        return node;
      case 'table':
        return {
          ...node,
          children: node.children.map((row) => ({
            ...row,
            children: row.children.map((cell) => ({
              ...cell,
              children: cell.children.map(inline),
            })),
          })),
        };
      default:
        return { type: 'paragraph', children: [literal(node)] };
    }
  }

  const children = tree.children.map(block);
  // Shallowest authored depth becomes h4, the next h5, every deeper one h6.
  const depths = [...new Set(headings.map((heading) => heading.depth))].sort(
    (a, b) => a - b,
  );
  for (const heading of headings) {
    heading.depth = Math.min(4 + depths.indexOf(heading.depth), 6) as 4 | 5 | 6;
  }
  return children;
}

export const remarkUserMarkdown: Plugin<[ImageResolver], Root> =
  (resolveImage) => (tree, file) => {
    tree.children = restrictMarkdown(tree, String(file), resolveImage);
  };

export function userMarkdownPlainText(
  source: string,
  uploads?: readonly UploadReceipt[],
): string {
  function blockText(node: Block): string {
    if (node.type === 'code') return node.value;
    if (node.type === 'blockquote')
      return node.children.map(blockText).join(' ');
    if (node.type === 'paragraph' || node.type === 'heading') {
      return node.children.map(inlineText).join('');
    }
    if (node.type === 'list') {
      return node.children
        .map((item) => item.children.map(blockText).join(' '))
        .join(' ');
    }
    if (node.type === 'table') {
      return node.children
        .map((row) =>
          row.children
            .map((cell) => cell.children.map(inlineText).join(''))
            .join(' '),
        )
        .join(' ');
    }
    return '';
  }

  return restrictMarkdown(
    parser.parse(source),
    source,
    userMarkdownImageResolver(uploads),
  )
    .map(blockText)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
