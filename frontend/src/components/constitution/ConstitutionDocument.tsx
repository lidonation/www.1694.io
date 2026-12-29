import type { ReactNode } from 'react';
import type {
  ConstitutionBlock,
  ConstitutionDocument as Document,
} from '@/services/requests/getConstitutionText';

type Item = Extract<ConstitutionBlock, { type: 'item' }>;
type Row = Extract<ConstitutionBlock, { type: 'row' }>;

function List({ items }: { items: Item[] }) {
  const roots: { item: Item; index: number; children: Item[] }[] = [];
  for (const [index, item] of items.entries()) {
    const parent = roots.at(-1);
    if (parent && item.depth > parent.item.depth) parent.children.push(item);
    else roots.push({ item, index, children: [] });
  }
  const Tag = roots.every(({ item }) => /[\p{L}\p{N}]/u.test(item.marker))
    ? 'ol'
    : 'ul';
  return (
    <Tag role="list" className="constitution-list">
      {roots.map(({ item, index, children }) => (
        <li key={index}>
          <span className="me-space-2 font-semibold">{item.marker}</span>
          {item.text}
          {children.length ? <List items={children} /> : null}
        </li>
      ))}
    </Tag>
  );
}

function Table({ rows }: { rows: Row[] }) {
  const [first, ...rest] = rows;
  return (
    <div
      data-table-scroll
      role="region"
      aria-label="Constitution table"
      tabIndex={0}
      className="my-space-4"
    >
      <table className="type-body-small w-full min-w-96 table-fixed border-collapse text-start">
        {first.header ? (
          <thead>
            <tr>
              {first.cells.map((cell, index) => (
                <th
                  key={index}
                  scope="col"
                  className="border-border-subtle p-space-1 border text-start"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {(first.header ? rest : rows).map((row, i) => (
            <tr key={i}>
              {row.cells.map((cell, j) => (
                <td key={j} className="border-border-subtle p-space-1 border">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const headingTags = ['h3', 'h4', 'h5', 'h6'] as const;
const headingClasses = [
  'font-semibold',
  'font-semibold',
  'type-prose-h5',
  'type-prose-h6',
];

/** A heading one level below its parent, never deeper than h6. */
function headingTag(level: number) {
  const index = Math.min(Math.max(level, 3), 6) - 3;
  return { Tag: headingTags[index], className: headingClasses[index] };
}

function renderBlocks(blocks: ConstitutionBlock[], parentLevel: number) {
  const result: ReactNode[] = [];
  for (let i = 0; i < blocks.length;) {
    const block = blocks[i];
    const start = i++;
    if (block.type === 'item') {
      const items = [block];
      while (blocks[i]?.type === 'item') items.push(blocks[i++] as Item);
      result.push(<List key={start} items={items} />);
    } else if (block.type === 'row') {
      const rows = [block];
      while (blocks[i]?.type === 'row' && !(blocks[i] as Row).header)
        rows.push(blocks[i++] as Row);
      result.push(<Table key={start} rows={rows} />);
    } else if (block.type === 'heading') {
      const { Tag, className } = headingTag(parentLevel + block.level);
      result.push(
        <Tag key={start} className={className}>
          {block.text}
        </Tag>,
      );
    } else {
      result.push(<p key={start}>{block.text}</p>);
    }
  }
  return result;
}

export function ConstitutionDocument({ document }: { document: Document }) {
  return (
    <div lang="en" className="cip-markdown">
      {document.parts.map((part) => {
        // Under the page's h2: a titled part is h3 and its sections h4; a
        // section of an untitled part moves up to h3 so no level is skipped.
        const partLevel = part.title ? 3 : 2;
        const SectionTag = partLevel === 3 ? 'h4' : 'h3';
        return (
          <div key={part.slug}>
            {part.title ? (
              <h3 id={part.slug} className="type-title-md">
                {part.title}
              </h3>
            ) : null}
            {part.sections.map((section) => (
              <div key={section.slug}>
                {section.title ? (
                  <SectionTag id={section.slug} className="type-prose-h4">
                    {section.title}
                  </SectionTag>
                ) : null}
                {renderBlocks(
                  section.blocks,
                  section.title ? partLevel + 1 : partLevel,
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
