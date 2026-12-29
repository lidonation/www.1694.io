'use client';

import type { ReactElement } from 'react';
import { useLocale } from 'next-intl';
import { usePreferences } from '@/hooks/usePreferences';
import { cx } from '@/components/ui/classes';
import {
  isTokenCurrency,
  lovelaceAdaValue,
  moneyValue,
} from '@/lib/valueFormatters';
import type { AmountValue, MoneyContext } from '@/lib/valueFormatters.types';
import { ExactValue } from './ExactValue';

const variants = {
  /** A headline amount on its own, as on the treasury-funded entity cards. */
  figure: 'type-title-md',
  /** Tables, lists and sentences: the size of the text around it, only bold. */
  inline: 'font-sans font-semibold tabular-nums',
} as const;

/** `currency` is ada unless named; null is a token we cannot name. */
export type MoneyProps = (
  | { value: AmountValue; lovelace?: never; currency?: string | null }
  | { lovelace: AmountValue; value?: never; currency?: never }
) & {
  variant?: keyof typeof variants;
  context?: MoneyContext;
  sign?: '+' | '−';
  /** Off inside a link, button or label, which cannot hold another tab stop. */
  tooltip?: boolean;
};

/** Every amount of money the site shows. A rounded amount carries its exact value. */
export function Money({
  value,
  lovelace,
  currency = 'ADA',
  variant = 'inline',
  context = 'list',
  sign,
  tooltip = true,
}: MoneyProps) {
  const locale = useLocale();
  const preference = usePreferences().preferences.adaAmounts;
  const amount = lovelace === undefined ? value : lovelaceAdaValue(lovelace);
  const format = (as: MoneyContext) =>
    moneyValue(amount, { locale, currency, preference, context: as });
  const text = format(context);
  const exact = format('signing');
  const ticker =
    currency && isTokenCurrency(currency) && text !== '—'
      ? `\u00a0${currency}`
      : '';
  // "₳ 1" and "₳ 1.00" are the same amount, so only a rounded one needs its exact value.
  const rounded = text !== exact && text !== format('plain');
  return (
    <span
      data-money={variant}
      className={cx(variants[variant], 'wrap-break-word')}
    >
      {text !== '—' && sign}
      {tooltip && rounded ? (
        <ExactValue exact={exact + ticker}>{text}</ExactValue>
      ) : (
        text
      )}
      {ticker && <span translate="no">{ticker}</span>}
    </span>
  );
}

/**
 * Amounts inside a translated sentence, where a tab stop would interrupt reading:
 * `t.rich('fee', { ...moneyValues({ amount: { lovelace } }) })`.
 * ICU passes elements through untouched, but next-intl types arguments as text.
 */
export function moneyValues<Name extends string>(
  amounts: Record<Name, MoneyProps>,
): Record<Name, string> {
  const elements: Record<string, ReactElement> = {};
  for (const [name, props] of Object.entries<MoneyProps>(amounts))
    elements[name] = <Money key={name} tooltip={false} {...props} />;
  return elements as unknown as Record<Name, string>;
}
