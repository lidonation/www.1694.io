import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import type { JSONContent } from '@tiptap/core';
import { httpsDestination, siteUploadAddress } from './userMarkdown';

/** `site`: notes, responses and comments. `anchor`: rationales and profiles. */
export type MarkdownReader = 'site' | 'anchor';

const parser = unified().use(remarkParse).use(remarkGfm);
const writer = unified().use(remarkGfm).use(remarkStringify, {
  bullet: '-',
  emphasis: '*',
  rule: '-',
  listItemIndent: 'one',
});

type Root = ReturnType<typeof parser.parse>;
type Block = Root['children'][number];
type Inline = Extract<Block, { type: 'paragraph' }>['children'][number];
type ListItem = Extract<Block, { type: 'list' }>['children'][number];
type Mark = NonNullable<JSONContent['marks']>[number];

/** Raised for Markdown the formatted view cannot hold without changing it. */
class Unsupported extends Error {}

export function linkAllowed(url: string, reader: MarkdownReader) {
  return reader === 'site'
    ? !!httpsDestination(url)
    : /^(?:https?|ipfs|mailto):/i.test(url);
}

/** The words of an address typed without link marks, such as an email. */
function bareAddress(node: Extract<Inline, { type: 'link' }>) {
  const [only] = node.children;
  if (node.children.length !== 1 || only.type !== 'text') return;
  const { start, end } = node.position ?? {};
  // Link marks make the source longer than the words it shows.
  if (start && end && end.offset! - start.offset! !== only.value.length) return;
  return only.value;
}

function readInline(
  nodes: readonly Inline[],
  reader: MarkdownReader,
  marks: Mark[] = [],
): JSONContent[] {
  return nodes.flatMap((node): JSONContent[] => {
    switch (node.type) {
      case 'text':
        return node.value ? [{ type: 'text', text: node.value, marks }] : [];
      case 'inlineCode':
        return [
          {
            type: 'text',
            text: node.value,
            marks: [...marks, { type: 'code' }],
          },
        ];
      case 'break':
        return [{ type: 'hardBreak', marks }];
      case 'strong':
        return readInline(node.children, reader, [...marks, { type: 'bold' }]);
      case 'emphasis':
        return readInline(node.children, reader, [
          ...marks,
          { type: 'italic' },
        ]);
      case 'link':
        if (node.title || !linkAllowed(node.url, reader)) {
          // Readers see an address they cannot open as plain words.
          const words = bareAddress(node);
          if (!words) throw new Unsupported();
          return [{ type: 'text', text: words, marks }];
        }
        return readInline(node.children, reader, [
          ...marks,
          { type: 'link', attrs: { href: node.url } },
        ]);
      case 'image':
        if (reader !== 'site' || node.title || !siteUploadAddress(node.url))
          throw new Unsupported();
        return [
          {
            type: 'image',
            attrs: { src: node.url, alt: node.alt || '' },
            marks,
          },
        ];
      default:
        throw new Unsupported();
    }
  });
}

function readItem(item: ListItem, reader: MarkdownReader): JSONContent {
  if (typeof item.checked === 'boolean') throw new Unsupported();
  const content = item.children.map((child) => readBlock(child, reader));
  // The editor needs a line of text first; left empty, it is never written.
  if (content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
  return { type: 'listItem', attrs: { spread: !!item.spread }, content };
}

function readBlock(node: Block, reader: MarkdownReader): JSONContent {
  switch (node.type) {
    case 'paragraph':
      return { type: 'paragraph', content: readInline(node.children, reader) };
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: node.depth },
        content: readInline(node.children, reader),
      };
    case 'blockquote':
      return {
        type: 'blockquote',
        content: node.children.map((child) => readBlock(child, reader)),
      };
    case 'list':
      return {
        type: node.ordered ? 'orderedList' : 'bulletList',
        attrs: {
          spread: !!node.spread,
          ...(node.ordered ? { start: node.start ?? 1 } : {}),
        },
        content: node.children.map((item) => readItem(item, reader)),
      };
    case 'code':
      if (node.meta) throw new Unsupported();
      return {
        type: 'codeBlock',
        attrs: { language: node.lang ?? null },
        content: node.value ? [{ type: 'text', text: node.value }] : [],
      };
    case 'thematicBreak':
      if (reader === 'site') throw new Unsupported();
      return { type: 'horizontalRule' };
    case 'table':
      return {
        type: 'table',
        content: node.children.map((row, rowIndex) => ({
          type: 'tableRow',
          content: row.children.map((cell, column) => ({
            type: rowIndex ? 'tableCell' : 'tableHeader',
            attrs: { align: node.align?.[column] ?? null },
            content: [
              { type: 'paragraph', content: readInline(cell.children, reader) },
            ],
          })),
        })),
      };
    default:
      throw new Unsupported();
  }
}

const markOrder = ['link', 'bold', 'italic'] as const;

function sameMark(node: JSONContent, mark: Mark) {
  const other = node.marks?.find(({ type }) => type === mark.type);
  return !!other && other.attrs?.href === mark.attrs?.href;
}

/** Spaces and line breaks cannot open or close emphasis, so they move outside. */
function wrapInline(mark: Mark, children: Inline[]): Inline[] {
  if (mark.type === 'link')
    return [
      { type: 'link', url: String(mark.attrs?.href ?? ''), children } as Inline,
    ];
  const before: Inline[] = [];
  const after: Inline[] = [];
  const inner = [...children];
  const lift = (at: 0 | -1, side: Inline[], space: RegExp) => {
    for (let edge = inner.at(at); edge; edge = inner.at(at)) {
      if (edge.type === 'break') {
        side.push(edge);
        inner.splice(at, 1);
        continue;
      }
      const found = edge.type === 'text' && space.exec(edge.value)?.[0];
      if (edge.type !== 'text' || !found) return;
      side.push({ type: 'text', value: found });
      const value = edge.value.replace(space, '');
      if (value) return void inner.splice(at, 1, { type: 'text', value });
      inner.splice(at, 1);
    }
  };
  lift(0, before, /^\s+/);
  lift(-1, after, /\s+$/);
  after.reverse();
  if (!inner.length) return [...before, ...after];
  return [
    ...before,
    {
      type: mark.type === 'bold' ? 'strong' : 'emphasis',
      children: inner,
    } as Inline,
    ...after,
  ];
}

function writeInline(nodes: readonly JSONContent[], from = 0): Inline[] {
  for (let order = from; order < markOrder.length; order += 1) {
    const type = markOrder[order];
    if (!nodes.some((node) => node.marks?.some((mark) => mark.type === type)))
      continue;
    const out: Inline[] = [];
    for (let at = 0; at < nodes.length;) {
      const mark = nodes[at].marks?.find((item) => item.type === type);
      let end = at + 1;
      while (
        end < nodes.length &&
        (mark
          ? sameMark(nodes[end], mark)
          : !nodes[end].marks?.some((item) => item.type === type))
      )
        end += 1;
      const inner = writeInline(nodes.slice(at, end), order + 1);
      out.push(...(mark ? wrapInline(mark, inner) : inner));
      at = end;
    }
    return joinText(out);
  }
  return joinText(
    nodes.flatMap((node): Inline[] => {
      if (node.type === 'hardBreak') return [{ type: 'break' }];
      if (node.type === 'image')
        return [
          {
            type: 'image',
            url: String(node.attrs?.src ?? ''),
            alt: String(node.attrs?.alt ?? ''),
          },
        ];
      if (!node.text) return [];
      if (node.marks?.some((mark) => mark.type === 'code'))
        return [{ type: 'inlineCode', value: node.text.replace(/\n+/g, ' ') }];
      return [{ type: 'text', value: node.text }];
    }),
  );
}

function joinText(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    const last = out.at(-1);
    if (node.type === 'text' && last?.type === 'text')
      out[out.length - 1] = { type: 'text', value: last.value + node.value };
    else out.push(node);
  }
  return out;
}

const blank = (node: Inline | undefined) =>
  node?.type === 'break' || (node?.type === 'text' && !node.value.trim());

/** Markdown drops space at the edges of a block, so none is written there. */
function writeLine(content: readonly JSONContent[] = []): Inline[] {
  const nodes = writeInline(content);
  while (blank(nodes[0])) nodes.shift();
  while (blank(nodes.at(-1))) nodes.pop();
  const first = nodes[0];
  if (first?.type === 'text')
    nodes[0] = { type: 'text', value: first.value.trimStart() };
  const last = nodes.at(-1);
  if (last?.type === 'text')
    nodes[nodes.length - 1] = { type: 'text', value: last.value.trimEnd() };
  return nodes;
}

/** Markdown has no merged cells, so each one is followed by empty cells. */
function writeRows(rows: readonly JSONContent[]) {
  const held: number[] = [];
  return rows.map((row) => {
    const cells: Inline[][] = [];
    const skipHeld = () => {
      while (held[cells.length]) {
        held[cells.length] -= 1;
        cells.push([]);
      }
    };
    for (const cell of row.content ?? []) {
      skipHeld();
      const words = writeLine(
        (cell.content ?? []).flatMap((part) => part.content ?? []),
      );
      for (let column = 0; column < (cell.attrs?.colspan ?? 1); column += 1) {
        held[cells.length] = (cell.attrs?.rowspan ?? 1) - 1;
        cells.push(column ? [] : words);
      }
    }
    skipHeld();
    return {
      type: 'tableRow',
      children: cells.map((children) => ({ type: 'tableCell', children })),
    };
  });
}

function writeBlocks(nodes: readonly JSONContent[] = []): Block[] {
  return nodes.flatMap((node): Block[] => {
    switch (node.type) {
      case 'paragraph': {
        const children = writeLine(node.content);
        return children.length ? [{ type: 'paragraph', children }] : [];
      }
      case 'heading': {
        const children = writeLine(node.content);
        return children.length
          ? [{ type: 'heading', depth: node.attrs?.level ?? 2, children }]
          : [];
      }
      case 'blockquote': {
        const children = writeBlocks(node.content);
        return children.length
          ? [{ type: 'blockquote', children } as Block]
          : [];
      }
      case 'bulletList':
      case 'orderedList':
        return [
          {
            type: 'list',
            ordered: node.type === 'orderedList',
            start:
              node.type === 'orderedList' ? (node.attrs?.start ?? 1) : null,
            spread: !!node.attrs?.spread,
            children: (node.content ?? []).map((item) => ({
              type: 'listItem',
              spread: !!item.attrs?.spread,
              children: writeBlocks(item.content),
            })),
          } as Block,
        ];
      case 'codeBlock':
        return [
          {
            type: 'code',
            lang: node.attrs?.language || null,
            value: (node.content ?? []).map(({ text }) => text ?? '').join(''),
          },
        ];
      case 'horizontalRule':
        return [{ type: 'thematicBreak' }];
      case 'table': {
        const rows = node.content ?? [];
        return [
          {
            type: 'table',
            align: (rows[0]?.content ?? []).map(
              (cell) => cell.attrs?.align ?? null,
            ),
            children: writeRows(rows),
          } as Block,
        ];
      }
      default:
        return [];
    }
  });
}

export function documentToMarkdown(document: JSONContent): string {
  return writer
    .stringify({ type: 'root', children: writeBlocks(document.content) })
    .replace(/\n$/, '');
}

/** What a reader sees, without positions or details that change nothing. */
function shape(source: string) {
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      const out: unknown[] = [];
      for (const child of node.map(clean)) {
        const last = out.at(-1) as { type?: string; value?: string };
        const next = child as { type?: string; value?: string };
        if (last?.type === 'text' && next?.type === 'text')
          out[out.length - 1] = {
            ...last,
            value: `${last.value}${next.value}`,
          };
        else out.push(child);
      }
      return out;
    }
    if (!node || typeof node !== 'object') return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key, value]) => key !== 'position' && value != null)
        .map(([key, value]) => [key, clean(value)]),
    );
  };
  return JSON.stringify(clean(parser.parse(source)));
}

/** Null when the formatted view would lose or change part of the text. */
export function markdownToDocument(
  source: string,
  reader: MarkdownReader,
): JSONContent | null {
  try {
    const content = parser
      .parse(source)
      .children.map((node) => readBlock(node, reader));
    const document = {
      type: 'doc',
      content: content.length ? content : [{ type: 'paragraph' }],
    };
    return shape(documentToMarkdown(document)) === shape(source)
      ? document
      : null;
  } catch (error) {
    if (error instanceof Unsupported) return null;
    throw error;
  }
}
