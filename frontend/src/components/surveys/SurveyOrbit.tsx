import { useId } from 'react';
import {
  exactInteger,
  pointTotal,
  type AnswerRule,
  type QuestionDraft,
} from './surveyAnswerDraft';

function numberShare(
  rule: Extract<AnswerRule, { tag: 4 }>,
  number: bigint | null,
) {
  if (number === null) return 0;
  if (rule.max === rule.min) return 1;
  return Number(number - rule.min) / Number(rule.max - rule.min);
}

function orbitCaption(rule: AnswerRule, draft: QuestionDraft, count: number) {
  switch (rule.tag) {
    case 2:
    case 3:
      return `${count} / ${rule.max}`;
    case 4:
      return String(exactInteger(draft.number) ?? '—');
    case 5:
      return `${pointTotal(draft.values)} / ${rule.budget}`;
    default:
      return '';
  }
}

// Arc segments as shares of the full ring: one per allocated option, or one
// for a numeric answer's position between its bounds.
function orbitShares(rule: AnswerRule, draft: QuestionDraft) {
  if (rule.tag === 4)
    return [{ index: 0, share: numberShare(rule, exactInteger(draft.number)) }];
  if (rule.tag !== 5) return [];
  const total = pointTotal(draft.values);
  const ring = total > rule.budget ? total : rule.budget;
  if (ring <= BigInt(0)) return [];
  return Object.entries(draft.values ?? {}).map(([index, value]) => ({
    index: Number(index),
    share: Number(exactInteger(value) ?? 0) / Number(ring),
  }));
}

// Lay the shares end to end around the ring, clamped so they never overlap.
function orbitParts(rule: AnswerRule, draft: QuestionDraft) {
  const parts: { index: number; start: number; length: number }[] = [];
  let start = 0;
  for (const { index, share } of orbitShares(rule, draft)) {
    const length = Math.min(1 - start, Math.max(0, share));
    parts.push({ index, start, length });
    start += length;
  }
  return parts;
}

const palette = [
  'var(--action-primary)',
  'var(--accent)',
  'var(--status-success)',
  'var(--text-secondary)',
];
export function SurveyOrbit({
  rule,
  draft,
}: {
  rule: AnswerRule;
  draft: QuestionDraft;
}) {
  const id = useId();
  const count = draft.choices?.length ?? 0;
  const picking = rule.tag === 2 || rule.tag === 3;
  if (!picking && rule.tag !== 4 && rule.tag !== 5) return null;
  const caption = orbitCaption(rule, draft, count);
  const parts = orbitParts(rule, draft);
  return (
    <svg
      viewBox="0 0 240 240"
      aria-hidden="true"
      className="mx-auto size-28 max-w-full sm:size-56"
    >
      {picking ? (
        <>
          <defs>
            <g id={id}>
              {Array.from({ length: 18 }, (_, i) => (
                <circle
                  key={i}
                  cx={120 + 15 * Math.sin(i / 3)}
                  cy={18 + i * 2.35}
                  r={1 + (i % 3) * 0.45}
                  opacity={0.35 + i / 30}
                />
              ))}
            </g>
          </defs>
          <g
            key={count}
            className="origin-center motion-safe:animate-[spin_1.2s_ease-out_1]"
          >
            {Array.from({ length: 60 }, (_, i) => (
              <use
                key={i}
                href={`#${id}`}
                transform={`rotate(${6 * i} 120 120)`}
                fill={
                  i * rule.max < count * 60
                    ? 'var(--accent)'
                    : 'var(--action-primary)'
                }
              />
            ))}
          </g>
        </>
      ) : (
        <g fill="none" strokeWidth="16" transform="rotate(-90 120 120)">
          <circle cx="120" cy="120" r="91" stroke="var(--border-subtle)" />
          {parts.map(({ index, start, length }) => (
            <circle
              key={index}
              cx="120"
              cy="120"
              r="91"
              stroke={palette[index % palette.length]}
              pathLength="1"
              strokeDasharray={`${length} 1`}
              strokeDashoffset={-start}
              className="motion-safe:transition-all"
            />
          ))}
        </g>
      )}
      <text
        x="120"
        y="120"
        dominantBaseline="central"
        textAnchor="middle"
        className="fill-text-primary font-semibold"
        fontSize={Math.min(32, 190 / caption.length)}
      >
        {caption}
      </text>
    </svg>
  );
}
