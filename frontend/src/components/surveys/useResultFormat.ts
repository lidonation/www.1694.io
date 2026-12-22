import { useFormatter, useTranslations } from 'next-intl';
import type { ResultDefinition } from './surveyResultFigures';

// One way to write numbers, shares and option names, folded or open.
export function useResultFormat(definition: ResultDefinition) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const num = (value: number | string | bigint | null | undefined) => {
    if (value == null) return t('notAvailable');
    if (typeof value !== 'string')
      return fmt.number(value, { maximumFractionDigits: 2 });
    if (!value.includes('.')) return fmt.number(BigInt(value));
    const parsed = Number(value);
    // Past this size a float would change the figure, so keep it as recorded.
    return Math.abs(parsed) > Number.MAX_SAFE_INTEGER
      ? value
      : fmt.number(parsed, { maximumFractionDigits: 2 });
  };
  const percent = (ratio: number) =>
    fmt.number(ratio, { style: 'percent', maximumFractionDigits: 1 });
  const label = (id: number) =>
    definition.options?.[id] || t('option', { n: id + 1 });
  return { num, percent, label };
}
