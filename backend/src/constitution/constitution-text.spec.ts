import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  constitutionMarkdown,
  parseConstitutionText,
} from './constitution-text';
import type { ConstitutionText } from './constitution.types';

const fixture = (id: string) =>
  readFileSync(join(__dirname, 'fixtures', `constitution-${id}.md`));
const parse = (id: string) =>
  parseConstitutionText(fixture(id).toString('utf8'));
const articles = (last: number) =>
  ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
    .slice(0, last)
    .map((n) => `Article ${n}`);
const slugs = (text: ConstitutionText) =>
  text.parts.flatMap((p) => [p.slug, ...p.sections.map((s) => s.slug)]);
const blocks = (text: ConstitutionText) =>
  text.parts.flatMap((p) => p.sections.flatMap((s) => s.blocks));

describe('the five constitution texts on chain', () => {
  const second = [
    'Preamble',
    'Defined terms',
    ...articles(4),
    'Appendix I',
    'Appendix II',
  ];
  it.each([
    ['2.4', second, 32],
    ['2.3', second, 32],
    ['2.0', second, 32],
    ['1.0', ['Preamble', ...articles(8), 'Appendix I', 'Appendix II'], 57],
    [
      'interim',
      [
        'Introductory notes',
        'Preamble',
        ...articles(8),
        'Appendix I',
        'Appendix II',
      ],
      39,
    ],
  ])(
    '%s gives the parts of the contents rail and every numbered section',
    (id, labels, sections) => {
      const text = parse(id);
      expect(text.title).toMatch(
        /^CARDANO BLOCKCHAIN ECOSYSTEM .*CONSTITUTION$/,
      );
      expect(text.parts.map((p) => p.label)).toEqual(labels);
      expect(
        text.parts.flatMap((p) => p.sections).filter((s) => s.title),
      ).toHaveLength(sections);
      expect(new Set(slugs(text)).size).toBe(slugs(text).length);
      expect(
        blocks(text).every((b) => b.type === 'row' || b.text.length > 0),
      ).toBe(true);
    },
  );

  it('puts the Interim articles at the level of its appendices and of the other texts', () => {
    const interim = parse('interim');
    const article = interim.parts.find((p) => p.label === 'Article VI');
    const appendix = interim.parts.find((p) => p.label === 'Appendix I');
    expect(article).toMatchObject({
      slug: 'article-vi',
      title: 'ARTICLE VI CONSTITUTIONAL COMMITTEE',
    });
    expect(article?.sections.map((s) => s.slug)).toEqual([
      'article-vi-section-1',
      'article-vi-section-2',
      'article-vi-section-3',
      'article-vi-section-4',
      'article-vi-section-5',
    ]);
    expect(appendix?.sections[0]).toMatchObject({
      slug: 'appendix-i-1',
      title: '1 INTRODUCTION',
    });
    // Its appendix is one level higher than its articles; depth counts from each part.
    expect(
      appendix?.sections
        .find((s) => s.slug === 'appendix-i-2')
        ?.blocks.filter((b) => b.type === 'heading')
        .slice(1, 4),
    ).toEqual([
      { type: 'heading', level: 1, text: '2.1 Critical Protocol Parameters' },
      {
        type: 'heading',
        level: 2,
        text: 'Parameters that are Critical to the Operation of the Blockchain',
      },
      { type: 'heading', level: 3, text: 'Guardrails' },
    ]);
  });

  it('keeps sections and headings of v2.4 in document order with plain text', () => {
    const text = parse('2.4');
    expect(text.parts[0]).toMatchObject({
      slug: 'preamble',
      title: 'PREAMBLE',
      sections: [{ slug: 'preamble-intro', title: null }],
    });
    expect(text.parts[0].sections[0].blocks[0]).toEqual({
      type: 'paragraph',
      text: expect.stringMatching(
        /^Cardano is a decentralized ecosystem of blockchain technology, smart contracts, and community governance,/,
      ),
    });
    const guardrails = text.parts.find((p) => p.label === 'Appendix I');
    expect(
      guardrails?.sections.slice(0, 4).map((s) => [s.slug, s.title]),
    ).toEqual([
      ['appendix-i-1', '1. Introduction'],
      [
        'appendix-i-2',
        '2. Guardrails and Guidelines on "Parameter Update" actions',
      ],
      ['appendix-i-2-1', '2.1. Critical Protocol Parameters'],
      ['appendix-i-2-2', '2.2. Economic Parameters'],
    ]);
    expect(
      guardrails?.sections[2].blocks.filter((b) => b.type === 'heading'),
    ).toContainEqual({
      type: 'heading',
      level: 1,
      text: 'Parameters that are Critical to the Operation of the Blockchain',
    });
    expect(JSON.stringify(text)).not.toMatch(/\*\*|__/);
  });

  it('keeps list markers and depth', () => {
    const defined = parse('2.4').parts[1].sections[0].blocks;
    expect(defined.slice(0, 2)).toEqual([
      {
        type: 'item',
        marker: '1.',
        depth: 1,
        text: expect.stringMatching(/^Active Voting Stake\. The total amount/),
      },
      {
        type: 'item',
        marker: '2.',
        depth: 1,
        text: expect.stringMatching(/^Cardano Community\./),
      },
    ]);
    const items = blocks(parse('2.0')).filter((b) => b.type === 'item');
    expect(items).toContainEqual({
      type: 'item',
      marker: '1.',
      depth: 2,
      text: expect.stringMatching(
        /^Treasury withdrawal recipients shall appoint/,
      ),
    });
    expect(
      blocks(parse('1.0')).filter(
        (b) => b.type === 'item' && b.text.startsWith('Severity 1'),
      ),
    ).toEqual([expect.objectContaining({ marker: '•', depth: 1 })]);
    expect(
      blocks(parse('2.4')).filter(
        (b) => b.type === 'item' && /^\((y|x|~ - reason)\) /.test(b.text),
      ),
    ).toHaveLength(3);
  });

  it('gives the same slug to the same numbered section in every version', () => {
    for (const id of ['2.4', '1.0', 'interim'])
      expect(slugs(parse(id))).toContain('article-ii-section-1');
  });
});

describe('parseConstitutionText', () => {
  it('reads table rows, entities, inline markup and a text without part names', () => {
    expect(
      parseConstitutionText(
        [
          '# A charter',
          '',
          'Opening words.',
          '',
          '## First chapter',
          '',
          '### Rule A &amp; B',
          '',
          '| Name | **Value** |',
          '| --- | --- |',
          '| x | [link](https://example.org) `code` |',
          '',
          '> A *quoted* line',
          '',
          '#### Note',
          '',
          '3) third',
          '4) fourth',
          '   - inner <b>bold</b>',
          '',
          '## First chapter',
          '',
          'Again.',
        ].join('\n'),
      ),
    ).toEqual({
      title: 'A charter',
      parts: [
        {
          slug: 'text',
          label: 'Text',
          title: null,
          sections: [
            {
              slug: 'text-intro',
              title: null,
              blocks: [{ type: 'paragraph', text: 'Opening words.' }],
            },
          ],
        },
        {
          slug: 'first-chapter',
          label: 'First chapter',
          title: 'First chapter',
          sections: [
            {
              slug: 'first-chapter-rule-a-b',
              title: 'Rule A & B',
              blocks: [
                { type: 'row', header: true, cells: ['Name', 'Value'] },
                { type: 'row', header: false, cells: ['x', 'link code'] },
                { type: 'paragraph', text: 'A quoted line' },
                { type: 'heading', level: 1, text: 'Note' },
                { type: 'item', marker: '3)', depth: 1, text: 'third' },
                { type: 'item', marker: '4)', depth: 1, text: 'fourth' },
                { type: 'item', marker: '•', depth: 2, text: 'inner bold' },
              ],
            },
          ],
        },
        {
          slug: 'first-chapter-2',
          label: 'First chapter',
          title: 'First chapter',
          sections: [
            {
              slug: 'first-chapter-2-intro',
              title: null,
              blocks: [{ type: 'paragraph', text: 'Again.' }],
            },
          ],
        },
      ],
    });
  });

  it('keeps a deep heading that starts with "Article" inside its section', () => {
    const text = parseConstitutionText(
      [
        '## PREAMBLE',
        'Words.',
        '## ARTICLE I. ONE',
        '### Section 1',
        '##### Article 3 of the old text',
        'More.',
      ].join('\n\n'),
    );
    expect(text.parts.map((p) => p.label)).toEqual(['Preamble', 'Article I']);
    expect(text.parts[1].sections[0].blocks[0]).toEqual({
      type: 'heading',
      level: 2,
      text: 'Article 3 of the old text',
    });
  });

  it('keeps the blocks of a text that opens with a part rather than a title', () => {
    expect(
      parseConstitutionText(
        [
          '# PREAMBLE',
          '',
          'We the people.',
          '',
          '# ARTICLE I',
          '',
          '## Section 1',
          '',
          'Body text.',
          '',
          '- an item',
        ].join('\n'),
      ),
    ).toEqual({
      title: null,
      parts: [
        {
          slug: 'preamble',
          label: 'Preamble',
          title: 'PREAMBLE',
          sections: [
            {
              slug: 'preamble-intro',
              title: null,
              blocks: [{ type: 'paragraph', text: 'We the people.' }],
            },
          ],
        },
        {
          slug: 'article-i',
          label: 'Article I',
          title: 'ARTICLE I',
          sections: [
            {
              slug: 'article-i-section-1',
              title: 'Section 1',
              blocks: [
                { type: 'paragraph', text: 'Body text.' },
                { type: 'item', marker: '•', depth: 1, text: 'an item' },
              ],
            },
          ],
        },
      ],
    });
  });

  it('keeps the blocks of a text with no headings', () => {
    expect(parseConstitutionText('Only words.').parts).toEqual([
      {
        slug: 'text',
        label: 'Text',
        title: null,
        sections: [
          {
            slug: 'text-intro',
            title: null,
            blocks: [{ type: 'paragraph', text: 'Only words.' }],
          },
        ],
      },
    ]);
  });

  it('returns an empty outline for an empty text', () => {
    expect(parseConstitutionText('')).toEqual({ title: null, parts: [] });
  });

  // Seeded so a failure reproduces; texts from other networks are arbitrary.
  it('always yields unique slugs and well-formed blocks for random markdown', () => {
    let seed = 0x1694;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
    const words = [
      'ARTICLE I',
      'Section 2',
      'APPENDIX',
      'PREAMBLE',
      '2.1.',
      'é',
      '**b**',
      '&amp;',
      '<i>',
      '|',
      '',
      '#',
      '-',
      '1.',
    ];
    for (let run = 0; run < 300; run++) {
      const lines = Array.from({ length: Math.floor(random() * 30) }, () => {
        const text = Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
          pick(words),
        ).join(' ');
        return pick([
          `${'#'.repeat(1 + Math.floor(random() * 6))} ${text}`,
          text,
          `- ${text}`,
          `   1. ${text}`,
          `| ${text} | x |`,
          '| --- | --- |',
          '',
          '====',
          '> ' + text,
        ]);
      });
      const text = parseConstitutionText(lines.join('\n'));
      expect(new Set(slugs(text)).size).toBe(slugs(text).length);
      // A text keeps its list items whatever the headings around it.
      if (lines.some((line) => /^- [A-Za-z]/.test(line)))
        expect(blocks(text).some((block) => block.type === 'item')).toBe(true);
      for (const block of blocks(text)) {
        if (block.type === 'heading')
          expect(block.level).toBeGreaterThanOrEqual(1);
        if (block.type === 'item')
          expect(block.depth).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('constitutionMarkdown', () => {
  it('decodes UTF-8 text and refuses binary or invalid bytes', () => {
    expect(constitutionMarkdown(Buffer.from('Ünïcode'))).toBe('Ünïcode');
    expect(
      constitutionMarkdown(Buffer.from([0x25, 0x50, 0x44, 0x46, 0])),
    ).toBeNull();
    expect(constitutionMarkdown(Buffer.from([0xff, 0xfe, 0x41]))).toBeNull();
  });
});
