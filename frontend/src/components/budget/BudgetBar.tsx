'use client';
import { useLocale } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
export type BudgetBarPart = {
  key: string;
  label: string;
  value: string | number;
  styleIndex?: number;
};
// Ordered non-colour patterns shared by a bar part and its legend swatch:
// solid, diagonal, dotted, vertical and horizontal fills, each with an outline.
const patterns = [
  { className: 'bg-action-primary border-action-primary' },
  {
    className: 'border-action-primary bg-transparent border-dashed',
    style: {
      backgroundImage:
        'repeating-linear-gradient(45deg, transparent 0 3px, currentColor 3px 4px)',
    },
  },
  {
    className: 'bg-border-control border-text-secondary',
    style: {
      backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
      backgroundSize: '4px 4px',
    },
  },
  {
    className: 'border-text-primary bg-transparent border-dotted',
    style: {
      backgroundImage:
        'repeating-linear-gradient(90deg, transparent 0 3px, currentColor 3px 4px)',
    },
  },
  {
    className: 'bg-border-subtle border-text-primary',
    style: {
      backgroundImage:
        'repeating-linear-gradient(0deg, transparent 0 3px, currentColor 3px 4px)',
    },
  },
];
export const barPattern = (index: number) => patterns[index % patterns.length];

/** Exact display value: lovelace as full ada, or a locale-grouped count. */
export const formatBudgetValue = (
  value: string | number,
  locale: string,
  amount?: boolean,
) =>
  amount
    ? adaValue(lovelaceAdaValue(value), locale, 'full', 'signing')
    : new Intl.NumberFormat(locale).format(Number(value));

export function BudgetBar({
  parts,
  amount,
  maximum,
}: {
  parts: readonly BudgetBarPart[];
  amount?: boolean;
  maximum?: bigint;
}) {
  const locale = useLocale();
  const total =
    maximum ?? parts.reduce((sum, part) => sum + BigInt(part.value), BigInt(0));
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      {total > BigInt(0) && (
        <div
          aria-hidden="true"
          className="border-border-control rounded-small flex h-3 overflow-hidden border"
        >
          {parts.map((part, index) => (
            <span
              key={part.key}
              data-bar-part={part.key}
              className={`h-full border ${barPattern(part.styleIndex ?? index).className}`}
              style={{
                ...barPattern(part.styleIndex ?? index).style,
                width: `${Number((BigInt(part.value) * BigInt(10000)) / total) / 100}%`,
              }}
            />
          ))}
        </div>
      )}
      <ul className="gap-space-2 type-caption flex flex-col">
        {parts.map((part, index) => (
          <li key={part.key} className="gap-space-2 flex items-start">
            <span
              aria-hidden="true"
              className={`mt-space-1 h-3 w-3 shrink-0 border ${barPattern(part.styleIndex ?? index).className}`}
              style={barPattern(part.styleIndex ?? index).style}
            />
            <span>
              {part.label}:{' '}
              {amount ? (
                <Money lovelace={part.value} context="signing" />
              ) : (
                formatBudgetValue(part.value, locale)
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
