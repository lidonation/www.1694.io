import { Extension, Node } from '@tiptap/core';
import Code from '@tiptap/extension-code';
import Image from '@tiptap/extension-image';
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table';
import { DOMParser, Fragment, type Schema } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { linkAllowed, type MarkdownReader } from '@/lib/richMarkdown';
import { httpsDestination, siteUploadAddress } from '@/lib/userMarkdown';

const hidden = (fallback: unknown) => ({ default: fallback, rendered: false });

/** Details Markdown carries that the formatted view does not draw. */
const MarkdownDetails = Extension.create({
  name: 'markdownDetails',
  addGlobalAttributes: () => [
    {
      types: ['bulletList', 'orderedList', 'listItem'],
      attributes: { spread: hidden(false) },
    },
  ],
});

/** Kept when a text already has one; typing `---` stays as typed. */
const Rule = Node.create({
  name: 'horizontalRule',
  group: 'block',
  parseHTML: () => [{ tag: 'hr' }],
  renderHTML: () => ['hr'],
});

/** One line from a pasted cell, which may hold paragraphs or a list. */
function cellLine(cell: globalThis.Node, schema: Schema) {
  let line = Fragment.empty;
  DOMParser.fromSchema(schema)
    .parse(cell)
    .descendants((node) => {
      if (!node.isTextblock) return true;
      if (line.size && node.content.size)
        line = line.addToEnd(schema.text(' '));
      line = line.append(node.content);
      return false;
    });
  return Fragment.from(schema.nodes.paragraph.create(null, line));
}

/** The browser's own reading of a span, which bounds pasted values. */
const span = (cell: HTMLElement, name: 'colSpan' | 'rowSpan') =>
  (cell as HTMLTableCellElement)[name] || 1;

const cell = (tag: 'td' | 'th') => ({
  // A Markdown table cell holds one line of text.
  content: 'paragraph',
  parseHTML: () => [{ tag, getContent: cellLine }],
  addAttributes() {
    return {
      colspan: {
        default: 1,
        parseHTML: (element: HTMLElement) => span(element, 'colSpan'),
      },
      rowspan: {
        default: 1,
        parseHTML: (element: HTMLElement) => span(element, 'rowSpan'),
      },
      colwidth: hidden(null),
      align: hidden(null),
    };
  },
});

export function editorExtensions(reader: MarkdownReader) {
  return [
    StarterKit.configure({
      underline: false,
      strike: false,
      code: false,
      horizontalRule: false,
      trailingNode: false,
      dropcursor: { color: 'var(--action-primary)' },
      link: {
        openOnClick: false,
        defaultProtocol: 'https',
        isAllowedUri: (url) => linkAllowed(url, reader),
        shouldAutoLink: (url) => !!httpsDestination(url),
      },
    }),
    Code.extend({ excludes: '' }),
    MarkdownDetails,
    ...(reader === 'anchor' ? [Rule] : []),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader.extend(cell('th')),
    TableCell.extend(cell('td')),
    ...(reader === 'site'
      ? [
          Image.extend({
            // Pictures pasted from other sites would never reach a reader.
            parseHTML: () => [
              {
                tag: 'img[src]',
                getAttrs: (element) =>
                  siteUploadAddress(element.getAttribute('src') ?? '')
                    ? null
                    : false,
              },
            ],
            addNodeView:
              () =>
              ({ node }) => {
                const dom = document.createElement('img');
                dom.crossOrigin = 'use-credentials';
                dom.alt = node.attrs.alt || '';
                const src = siteUploadAddress(node.attrs.src);
                if (src) dom.src = src;
                return { dom };
              },
          }).configure({ inline: true }),
        ]
      : []),
  ];
}
