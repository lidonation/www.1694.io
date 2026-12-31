import { adaValue, moneyValue } from '@/lib/valueFormatters';
import type {
  ChartModel,
  ChartToken,
  ChartValue,
  ChartUnit,
} from './chart.types';

export const isChartToken = (unit: ChartUnit): unit is ChartToken =>
  unit === 'USDM' || unit === 'USDCx';

export function chartNumber(value: ChartValue): number {
  if (typeof value === 'string' && !/^-?\d+(\.\d+)?$/.test(value))
    throw new RangeError('Invalid chart value');
  const n = Number(value);
  if (!Number.isFinite(n)) throw new RangeError('Invalid chart value');
  return n;
}

export function formatChartValue(
  value: ChartValue | null,
  unit: ChartUnit,
  locale: string,
  compact = false,
) {
  if (value === null) return '—';
  chartNumber(value);
  if (unit === 'ada')
    return adaValue(
      value,
      locale,
      compact ? 'short' : 'full',
      compact ? 'headline' : 'signing',
    );
  if (isChartToken(unit)) {
    const amount = moneyValue(value, {
      locale,
      currency: unit,
      context: compact ? 'headline' : 'signing',
    });
    // The axis is too narrow for a ticker, which the card's unit line gives.
    return compact ? amount : `${amount}\u00a0${unit}`;
  }
  const text = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
    ...(compact
      ? { notation: 'compact' as const, maximumFractionDigits: 2 }
      : {}),
  }).format(value as number);
  return unit === 'percent' ? `${text}%` : text;
}

export function chartRows(model: ChartModel) {
  if (
    !Number.isSafeInteger(model.period.from) ||
    !Number.isSafeInteger(model.period.to) ||
    model.period.from > model.period.to
  )
    throw new RangeError('Invalid chart period');
  if (
    !model.series.length ||
    (model.series.length > 5 &&
      !(model.layout === 'rows' && model.kind === 'bars')) ||
    new Set(model.series.map((s) => s.key)).size !== model.series.length
  )
    throw new RangeError('Charts require one to five distinct series');
  const ids = new Set<string>();
  const epochs = new Set<number>();
  return [...model.rows]
    .filter(
      (row) => row.epoch >= model.period.from && row.epoch <= model.period.to,
    )
    .sort((a, b) => a.epoch - b.epoch)
    .map((row) => {
      if (
        ids.has(row.id) ||
        !Number.isSafeInteger(row.epoch) ||
        !Number.isFinite(Date.parse(row.ended)) ||
        (model.kind !== 'marks' && epochs.has(row.epoch))
      )
        throw new RangeError('Invalid chart row');
      ids.add(row.id);
      epochs.add(row.epoch);
      for (const s of model.series) {
        const value = row.values[s.key];
        if (value !== null) {
          const n = chartNumber(value);
          if ((model.kind === 'bars' || model.kind === 'bands') && n < 0)
            throw new RangeError('Stacks require non-negative values');
        }
      }
      return row;
    });
}

export const markerInPeriod = ({ marker, period }: ChartModel) =>
  marker && marker.epoch >= period.from && marker.epoch <= period.to
    ? marker
    : undefined;

export type ChartGeometry = ReturnType<typeof chartGeometry>;

export function chartGeometry(
  model: ChartModel,
  width: number,
  phone = width < 768,
) {
  const rows = chartRows(model);
  const top = 14,
    bottom = (model.plotHeight ?? 256) - 38,
    left =
      model.layout === 'rows' && width >= 700
        ? Math.min(260, width * 0.25)
        : Math.min(96, width * 0.28),
    right = width - 18;
  const span = Math.max(1, model.period.to - model.period.from);
  // Bars sit in one slot per epoch, so every bar-chart position (bar centre,
  // reading line, epoch label, pointer) uses the slot centre. Other kinds put
  // the first and last epoch on the plot edges.
  const slots = model.kind === 'bars';
  const scale = slots ? model.period.to - model.period.from + 1 : span;
  const offset = slots ? 0.5 : 0;
  const x = (epoch: number) =>
    left + ((epoch - model.period.from + offset) / scale) * (right - left);
  const epochAt = (px: number) =>
    model.period.from + ((px - left) / (right - left)) * scale - offset;
  const edge = (epoch: number) => x(epoch - offset);
  const group = phone ? 6 : 1;
  const buckets = new Map<number, typeof rows>();
  for (const row of rows) {
    const epoch =
      model.period.from +
      Math.floor((row.epoch - model.period.from) / group) * group;
    buckets.set(epoch, [...(buckets.get(epoch) ?? []), row]);
  }
  const bars = [...buckets].map(([epoch, items]) => ({
    epoch,
    end: Math.min(epoch + group - 1, model.period.to),
    values: model.series.map((s) =>
      items.some((r) => r.values[s.key] === null)
        ? null
        : items.reduce((sum, r) => sum + chartNumber(r.values[s.key]!), 0),
    ),
  }));
  const stacked = model.kind === 'bands' || model.kind === 'bars';
  const numbers: number[] = [];
  if (model.kind === 'bars') {
    for (const bar of bars)
      if (bar.values.every((v) => v !== null))
        numbers.push(bar.values.reduce<number>((sum, n) => sum + (n ?? 0), 0));
  } else {
    for (const row of rows) {
      let total = 0;
      for (const series of model.series) {
        const value = row.values[series.key];
        if (value === null) {
          if (stacked) break;
          continue;
        }
        const number = chartNumber(value);
        if (stacked) total += number;
        else numbers.push(number);
      }
      if (stacked) numbers.push(total);
    }
  }
  const average =
    model.referenceValue ??
    (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : 0);
  const zero =
    stacked ||
    model.startAtZero ||
    model.series.length > 1 ||
    model.kind === 'marks';
  const low = zero ? Math.min(0, ...numbers) : Math.min(...numbers, average);
  const high = Math.max(0, ...numbers, average);
  const spread = high - low || Math.max(Math.abs(high) * 0.1, 1);
  const raw = spread / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
  let min = zero
    ? Math.min(0, Math.floor(low / step) * step)
    : Math.floor(low / step) * step;
  if (!Number.isFinite(min)) min = 0;
  if (min === high && min > 0) min -= step;
  let max = Math.max(min + step * 2, Math.ceil(high / step) * step);
  if (model.domain) [min, max] = model.domain;
  const tickStep = model.domain ? (max - min) / 4 : step;
  const ticks = Array.from(
    { length: Math.round((max - min) / tickStep) + 1 },
    (_, i) => Number((min + i * tickStep).toPrecision(12)),
  );
  const y = (n: number) => bottom - ((n - min) / (max - min)) * (bottom - top);
  let labelCount = 7;
  if (phone) labelCount = 3;
  else if (width < 900) labelCount = 5;
  const epochRounding =
    10 ** Math.floor(Math.log10(Math.max(1, span / (labelCount - 1))));
  const epochTicks = Array.from(
    new Set(
      Array.from({ length: labelCount }, (_, i) => {
        if (i === 0) return model.period.from;
        if (i === labelCount - 1) return model.period.to;
        return Math.max(
          model.period.from,
          Math.min(
            model.period.to,
            Math.round(
              (model.period.from + (i / (labelCount - 1)) * span) /
                epochRounding,
            ) * epochRounding,
          ),
        );
      }),
    ),
  );

  return {
    rows,
    bars,
    min,
    max,
    ticks,
    epochTicks,
    x,
    epochAt,
    edge,
    y,
    top,
    bottom,
    left,
    right,
    phone,
    average,
    group,
  };
}
