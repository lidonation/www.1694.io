import { z } from 'zod';
import { cutTextSchema, oneLine, pageUrlSchema, writtenLength } from './fields';
import { pageInput } from './paging';
import { cutTextSlot, defineTool, fillWithText, roomIn } from './tool';
import { ToolError } from './tool-error';

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();

/** Page of the constitution on 1694.io. */
const PAGE = ['learn', 'cardano-governance-constitution'] as const;

const historyResponse = z.object({
  network: z.enum(['mainnet', 'preview']),
  inForceVersionId: z.string().nullable(),
  versions: z.array(
    z.object({
      id: z.string(),
      anchor: z.object({ hash: z.string() }).nullable(),
    }),
  ),
});

/** One line of the text for each block, with the document's own list markers. */
const blockText = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('heading'), text: z.string() }),
    z.object({ type: z.literal('paragraph'), text: z.string() }),
    z.object({
      type: z.literal('item'),
      marker: z.string(),
      text: z.string(),
    }),
    z.object({ type: z.literal('row'), cells: z.array(z.string()) }),
  ])
  .transform((block) => {
    if (block.type === 'row') return block.cells.join(' | ');
    return block.type === 'item' ? `${block.marker} ${block.text}` : block.text;
  });

const versionResponse = z.object({
  id: z.string(),
  name: z.string(),
  enteredForceEpoch: count.nullable(),
  anchor: z.object({ hash: z.string() }).nullable(),
  textCheck: z.enum(['match', 'mismatch', 'unreachable']),
  text: z
    .object({
      parts: z.array(
        z.object({
          slug: z.string(),
          label: z.string(),
          title: z.string().nullable(),
          sections: z.array(
            z.object({
              slug: z.string(),
              title: z.string().nullable(),
              blocks: z.array(blockText),
            }),
          ),
        }),
      ),
    })
    .nullable(),
});

/**
 * Splits text into pages that take at most `limit` characters of a result. It
 * splits between lines, or between words when one line is too long, so the
 * pages hold every word.
 */
function textPages(text: string, limit: number): string[] {
  const pages: string[] = [];
  let page = '';
  const add = (part: string, separator: string) => {
    const longer = page ? page + separator + part : part;
    if (writtenLength(longer) <= limit) {
      page = longer;
      return true;
    }
    return false;
  };
  for (const line of text.split('\n')) {
    if (add(line, '\n')) continue;
    if (page) pages.push(page);
    page = '';
    for (const word of line.split(' ')) {
      if (add(word, ' ')) continue;
      if (page) pages.push(page);
      page = word;
    }
  }
  return page ? [...pages, page] : pages;
}

const entry = z.object({ id: z.string(), title: z.string() });

export const getConstitution = defineTool({
  name: 'get_constitution',
  description:
    'Gives the Cardano constitution in force, one section at a time and word for word. Without a section it lists the parts. Give the ID of a part to list its sections, or of a section to read it; a part with one section is read at once. Long sections have pages. The guardrails are in appendix-i.',
  annotations,
  input: z.object({
    section: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(100)
      .optional()
      .describe('ID of a part or section, such as article-ii-section-7.'),
    page: pageInput.describe('Page of a long section.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    network: z.enum(['mainnet', 'preview']),
    version: z.string().describe('Name of the version in force.'),
    inForceSinceEpoch: count.optional(),
    matchesChain: z
      .boolean()
      .describe('False when the text differs from the one recorded on chain.'),
    parts: z.array(entry).optional(),
    sections: z.array(entry).optional(),
    section: entry.optional(),
    page: count.optional(),
    pages: count.optional(),
    text: z.string().optional().describe('The exact words, in English.'),
  }),
  async read(_, api) {
    const history = await api.get(['constitution'], historyResponse);
    const id = history.inForceVersionId;
    // Only the ledger decides which version is in force: never guess one.
    if (!id)
      throw new ToolError(
        'unavailable',
        undefined,
        '1694.io could not confirm which constitution is in force right now.',
      );
    const version = await api.get(
      ['constitution', 'versions', id],
      versionResponse,
    );
    const known = history.versions.find((one) => one.id === id)?.anchor;
    if (version.id !== id || !known || version.anchor?.hash !== known.hash)
      throw new ToolError('malformed_response');
    if (!version.text || version.textCheck === 'unreachable')
      throw new ToolError('unavailable');
    return { ...version, network: history.network, text: version.text };
  },
  project(raw, { input, pageUrl }) {
    const { parts } = raw.text;
    const at = (anchor?: string) => ({
      url: pageUrl(...PAGE) + (anchor ? `#${anchor}` : ''),
      network: raw.network,
      version: oneLine(raw.name, 80),
      inForceSinceEpoch: raw.enteredForceEpoch ?? undefined,
      matchesChain: raw.textCheck === 'match',
    });
    /** Titles share the room that is left, so every entry is listed. */
    const list = (
      key: 'parts' | 'sections',
      anchor: string | undefined,
      entries: { id: string; title: string }[],
    ) => {
      const titled = (limit: number) => ({
        ...at(anchor),
        [key]: entries.map(({ id, title }) => ({
          id,
          title: oneLine(title, limit),
        })),
      });
      const room = roomIn(titled(0)) / Math.max(entries.length, 1);
      return titled(Math.max(0, Math.min(Math.floor(room), 100)));
    };

    const { section: wanted, page } = input;
    if (!wanted)
      return list(
        'parts',
        undefined,
        parts.map(({ slug, label, title }) => ({
          id: slug,
          title: title ?? label,
        })),
      );
    const part = parts.find(
      ({ slug, sections }) =>
        slug === wanted || sections.some((one) => one.slug === wanted),
    );
    if (!part)
      throw new ToolError(
        'invalid_input',
        undefined,
        `section: Not in this constitution. Its parts are ${parts
          .map(({ slug }) => slug)
          .join(', ')}.`,
      );
    const partTitle = part.title ?? part.label;
    if (part.slug === wanted && part.sections.length !== 1)
      return list(
        'sections',
        part.slug,
        part.sections.map(({ slug, title }) => ({
          id: slug,
          title: title ?? partTitle,
        })),
      );
    const section =
      part.sections.find(({ slug }) => slug === wanted) ?? part.sections[0];
    const titled = {
      // The page has no heading to link to for text before a first section.
      ...at(section.title ? section.slug : part.slug),
      section: {
        id: section.slug,
        title: oneLine(section.title ?? partTitle, 120),
      },
    };
    const pages = textPages(
      section.blocks.join('\n'),
      roomIn({ ...titled, page: 10_000, pages: 10_000, text: '' }),
    );
    if (page > Math.max(pages.length, 1))
      throw new ToolError(
        'invalid_input',
        undefined,
        `page: This section has ${pages.length} pages.`,
      );
    return {
      ...titled,
      page,
      pages: Math.max(pages.length, 1),
      text: pages[page - 1] ?? '',
    };
  },
});

/** Comments the API gives at a time, and those that fit in a result. */
const COMMENTS_PER_READ = 20;
const COMMENTS_PER_PAGE = 4;
const PULL_REQUEST = 'https://github.com/cardano-foundation/CIPs/pull/380';

const historyPageResponse = z.object({
  page: count,
  pageSize: z.literal(COMMENTS_PER_READ),
  total: count,
  comments: z.array(
    z.object({
      kind: z.enum(['conversation', 'review']),
      author: z.string().nullable(),
      createdAt: z.string(),
      body: z.string(),
      url: z.url().startsWith(`${PULL_REQUEST}#`),
    }),
  ),
});

export const getCip1694History = defineTool({
  name: 'get_cip1694_history',
  description:
    'Reads the public GitHub discussion that shaped CIP-1694, the proposal behind Cardano on-chain governance: the comments on pull request 380, from November 2022 to July 2024. Oldest first, four per page. The discussion is closed. For current governance events use get_activity.',
  annotations,
  input: z.object({ page: pageInput }),
  output: z.object({
    url: pageUrlSchema,
    total: count.describe('Comments on all pages.'),
    page: count,
    pages: count,
    comments: z.array(
      z.object({
        kind: z
          .enum(['conversation', 'review'])
          .describe('A review comment is about a line of the text.'),
        author: z.string().nullable().describe('GitHub name.'),
        writtenAt: z.string(),
        body: cutTextSchema,
        originalUrl: z.url().describe('The full comment on GitHub.'),
      }),
    ),
  }),
  read: ({ page }, api) =>
    api.get(['cip1694', 'history'], historyPageResponse, {
      page: Math.ceil((page * COMMENTS_PER_PAGE) / COMMENTS_PER_READ),
    }),
  project(raw, { input, pageUrl }) {
    const start = ((input.page - 1) * COMMENTS_PER_PAGE) % COMMENTS_PER_READ;
    const rows = raw.comments
      .slice(start, start + COMMENTS_PER_PAGE)
      .map(({ kind, author, createdAt, body, url }) => ({
        text: body.replaceAll('\r\n', '\n').trim(),
        row: {
          kind,
          author,
          writtenAt: createdAt,
          body: cutTextSlot(),
          originalUrl: url,
        },
      }));
    const page = {
      url: pageUrl('learn', 'cip-1694'),
      total: raw.total,
      page: input.page,
      pages: Math.ceil(raw.total / COMMENTS_PER_PAGE),
      comments: rows.map(({ row }) => row),
    };
    return fillWithText(
      page,
      rows.map(({ row, text }) => ({ slot: row.body, text })),
    );
  },
});
