import { getSchema, type JSONContent } from '@tiptap/core';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, test } from 'vitest';
import { editorExtensions } from '@/components/editor/extensions';
import {
  documentToMarkdown,
  markdownToDocument,
  type MarkdownReader,
} from '@/lib/richMarkdown';

const schemas = {
  site: getSchema(editorExtensions('site')),
  anchor: getSchema(editorExtensions('anchor')),
};

const upload = '/attachments/files/11111111-1111-4111-8111-111111111111';

/** Through the editor's own schema, as opening and saving a text does. */
function reopen(source: string, reader: MarkdownReader = 'site') {
  const document = markdownToDocument(source, reader);
  if (!document) return null;
  const node = schemas[reader].nodeFromJSON(document);
  node.check();
  return documentToMarkdown(node.toJSON() as JSONContent);
}

describe('text kept exactly', () => {
  test.each([
    ['emphasis and code', 'A **bold** and *italic* line with `code`.'],
    ['bold inside a link', '[a **bold** link](https://1694.io/)'],
    ['bold code', '**`code`** and *`more`*'],
    ['nested emphasis', '**bold *both* bold** plain'],
    ['a line break in a paragraph', 'First line\nsecond line'],
    ['headings', '# One\n\ntext\n\n### Three\n\n###### Six'],
    ['nested lists', '- one\n- two\n  - nested\n    1. deep\n\nEnd.'],
    ['a list starting at three', '3. three\n4. four'],
    ['a list with space between items', '- one\n\n- two\n\nEnd.'],
    ['two paragraphs in an item', '- one\n\n  more\n\n- two'],
    ['a quote', '> quoted **words**\n>\n> second'],
    ['a code block', '```json\n{"a": 1}\n\n<b>\n```'],
    ['other scripts', 'Kiswahili, 日本語, ₳1,000 & "quotes" 👩‍🚀'],
    ['a picture', `Before\n\n![Chart](${upload})`],
  ])('%s', (_, source) => {
    expect(reopen(source)).toBe(source);
  });
});

test.each([
  ['other emphasis marks', '__bold__ _italic_', '**bold** *italic*'],
  ['other list marks', '* one\n* two', '- one\n- two'],
  [
    'table alignment and escaped pipes',
    '|A|B|\n|:-|-:|\n|**x**|1 \\| 2|',
    '| A     |      B |\n| :---- | -----: |\n| **x** | 1 \\| 2 |',
  ],
  [
    'a bare address',
    'See https://cardano.org now',
    'See <https://cardano.org> now',
  ],
])('rewrites %s without changing what readers see', (_, source, expected) => {
  expect(reopen(source)).toBe(expected);
});

test.each<[string, string, MarkdownReader]>([
  ['HTML', 'Some <b>bold</b> text', 'site'],
  ['strikethrough', 'Was ~~old~~ new', 'site'],
  ['checkboxes', '- [ ] todo\n- [x] done', 'site'],
  ['footnotes', 'Text[^1]\n\n[^1]: Note', 'anchor'],
  ['reference links', '[site][1]\n\n[1]: https://1694.io', 'anchor'],
  ['a link title', '[site](https://1694.io "Title")', 'site'],
  ['a link readers cannot open', '[site](http://1694.io)', 'site'],
  ['a script link', '[site](javascript:alert(1))', 'anchor'],
  ['a picture from another site', '![Chart](https://a.io/a.png)', 'site'],
  ['a rule that readers see as text', 'Above\n\n---\n\nBelow', 'site'],
  ['a picture readers do not see', `![Chart](${upload})`, 'anchor'],
])('leaves %s to the Markdown view', (_, source, reader) => {
  expect(markdownToDocument(source, reader)).toBeNull();
});

test('keeps links and rules that a published rationale can hold', () => {
  const source =
    '[terms](http://example.org/a) [file](ipfs://bafy)\n\n---\n\nEnd.';
  expect(reopen(source, 'anchor')).toBe(source);
});

const paragraph = (...content: JSONContent[]): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});
const text = (value: string, ...marks: string[]): JSONContent => ({
  type: 'text',
  text: value,
  marks: marks.map((type) => ({ type })),
});

test('moves spaces out of emphasis and drops them at the edges', () => {
  expect(
    documentToMarkdown(
      paragraph(text('Vote '), text(' no ', 'bold'), text('today  ')),
    ),
  ).toBe('Vote  **no** today');
  expect(documentToMarkdown(paragraph(text('  ', 'bold')))).toBe('');
});

test('writes nothing for an empty document', () => {
  expect(
    documentToMarkdown({ type: 'doc', content: [{ type: 'paragraph' }] }),
  ).toBe('');
  expect(reopen('')).toBe('');
});

/** Repeatable pseudo-random numbers, so a failure can be run again. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

const parser = unified().use(remarkParse).use(remarkGfm);
/** The words of one paragraph; anything read as formatting fails. */
function plainText(source: string) {
  const { children } = parser.parse(source);
  expect(children.map(({ type }) => type)).toEqual(['paragraph']);
  const words = (node: {
    type: string;
    value?: string;
    children?: unknown[];
  }) => {
    expect(['paragraph', 'text', 'link']).toContain(node.type);
    return (
      node.value ??
      (node.children as (typeof node)[])
        .map((child): string => words(child))
        .join('')
    );
  };
  return words(children[0] as Parameters<typeof words>[0]);
}

test('typed symbols are read back as the same words', () => {
  const pieces = [
    '*',
    '_',
    '`',
    '#',
    '>',
    '-',
    '+',
    '1.',
    '[',
    ']',
    '(',
    ')',
    '!',
    '|',
    '~',
    '<b>',
    '&amp;',
    '\\',
    '$',
    ':',
    '@',
    'https://a.io',
    'word',
    ' ',
    ' ',
    '\n',
    '₳',
  ];
  for (let seed = 1; seed <= 1500; seed += 1) {
    const next = random(seed);
    const value = Array.from(
      { length: 1 + next(9) },
      () => pieces[next(pieces.length)],
    )
      .join('')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');
    if (!value) continue;
    const source = documentToMarkdown(paragraph(text(value)));
    expect(plainText(source), `seed ${seed}: ${source}`).toBe(value);
  }
});

test.each<[string, string, MarkdownReader]>([
  ['an email', 'Mail a@b.com now', 'site'],
  ['a web address without https', 'See www.a.io or http://a.io now', 'site'],
  ['an item that starts with a heading', '- # Costs', 'site'],
  ['an item that starts with code', '- ```\n  x\n  ```', 'site'],
  ['an item that starts with a list', '- - nested', 'site'],
])('opens %s in the formatted view', (_, source, reader) => {
  const saved = reopen(source, reader);
  expect(saved).not.toBeNull();
  expect(parser.parse(saved!).children.map(({ type }) => type)).toEqual(
    parser.parse(source).children.map(({ type }) => type),
  );
});

test('emphasis is read back beside any character', () => {
  const bold = documentToMarkdown(
    paragraph(text('\u7406\u7531\uff1a', 'bold'), text('\u4e88\u7b97')),
  );
  expect(reopen(bold)).toBe(bold);
  expect(JSON.stringify(markdownToDocument(bold, 'site'))).toContain('"bold"');
  expect(
    documentToMarkdown(
      paragraph(
        text('Vote', 'bold'),
        { type: 'hardBreak', marks: [{ type: 'bold' }] },
        text('no'),
      ),
    ),
  ).toBe('**Vote**\\\nno');
});

test('merged table cells keep the columns in line', () => {
  const cell = (value: string, attrs = {}): JSONContent => ({
    type: 'tableCell',
    attrs,
    content: [{ type: 'paragraph', content: [text(value)] }],
  });
  const row = (...content: JSONContent[]) => ({ type: 'tableRow', content });
  expect(
    documentToMarkdown({
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            row(cell('a', { colspan: 2 }), cell('b')),
            row(cell('1', { rowspan: 2 }), cell('2'), cell('3')),
            row(cell('4'), cell('5')),
          ],
        },
      ],
    }),
  ).toBe('| a |   | b |\n| - | - | - |\n| 1 | 2 | 3 |\n|   | 4 | 5 |');
});

test('formatted text is read back with the same words and marks', () => {
  const pieces = [
    'a',
    'b.',
    ' ',
    ' c',
    'd ',
    '"q"',
    '(x)',
    '!',
    '*',
    '\n',
    '\u4e88',
    '\u3002',
    '1.',
  ];
  const marks = ['bold', 'italic', 'code'];
  /** Every visible character with its marks. */
  const visible = (node: JSONContent): string[] => [
    ...(node.type === 'image' ? ['picture'] : []),
    ...[...(node.text ?? '')]
      .filter((character) => character.trim())
      .map(
        (character) =>
          `${character}${(node.marks ?? [])
            .map(({ type }) => type)
            .sort()
            .join()}`,
      ),
    ...(node.content ?? []).flatMap(visible),
  ];
  for (let seed = 1; seed <= 1500; seed += 1) {
    const next = random(seed);
    const content = Array.from({ length: 1 + next(5) }, (): JSONContent => {
      const chosen = marks.filter(() => !next(3));
      const plain = chosen
        .filter((type) => type !== 'code')
        .map((type) => ({ type }));
      const kind = next(8);
      if (!kind) return { type: 'hardBreak', marks: plain };
      if (kind === 1)
        return { type: 'image', attrs: { src: upload, alt: '' }, marks: plain };
      return text(
        Array.from(
          { length: 1 + next(3) },
          () => pieces[next(pieces.length)],
        ).join(''),
        ...chosen,
      );
    });
    const node = schemas.site.nodeFromJSON(paragraph(...content));
    const document = node.toJSON() as JSONContent;
    const source = documentToMarkdown(document);
    expect(
      visible(markdownToDocument(source, 'site') ?? {}),
      `seed ${seed}: ${source}`,
    ).toEqual(visible(document));
  }
}, 15000);
