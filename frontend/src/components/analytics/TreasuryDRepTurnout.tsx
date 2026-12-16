'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { focusRing } from '@/components/ui/classes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import { Link } from '@/navigation';
import { getTreasuryDRepTurnout } from '@/services/requests/getTreasuryDRepTurnout';

const rows = [
  ['eligible', 'eligible_credentialed_lovelace'],
  ['participating', 'participating_lovelace'],
  ['yes', 'yes_lovelace'],
  ['no', 'no_lovelace'],
  ['abstain', 'explicit_abstain_lovelace'],
  ['nonVoting', 'non_voting_lovelace'],
  ['alwaysAbstain', 'always_abstain_lovelace'],
  ['alwaysNoConfidence', 'always_no_confidence_lovelace'],
] as const;

export function TreasuryDRepTurnout() {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const t = useTranslations('treasuryDRepTurnout');
  const format = useFormatter();
  const locale = useLocale();
  const [input, setInput] = useState('');
  const [action, setAction] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const query = useQuery({
    queryKey: ['preview-treasury-drep-turnout', action],
    queryFn: action
      ? ({ signal }) => getTreasuryDRepTurnout(action, signal)
      : skipToken,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const result = query.isError ? undefined : query.data;

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const canonical = canonicalGovernanceActionId(input.trim());
    setInvalid(!canonical);
    if (!canonical) {
      setAction(null);
      inputRef.current?.focus();
    } else if (canonical === action) void query.refetch();
    else setAction(canonical);
  }

  const percent = (ratio: number) =>
    format.number(ratio, {
      style: 'percent',
      maximumFractionDigits: 2,
    });
  let share: string | undefined;
  if (result) {
    const cast = BigInt(result.participating_lovelace);
    const eligible = BigInt(result.eligible_credentialed_lovelace);
    const scaled = cast * BigInt(10_000);
    const rounded = Number((scaled + eligible / BigInt(2)) / eligible);
    // Reserve exact endpoints for genuinely zero or complete participation.
    share =
      cast > BigInt(0) && scaled < eligible
        ? t('lessThan', { amount: percent(0.0001) })
        : percent(
            (cast < eligible ? Math.min(rounded, 9999) : rounded) / 10_000,
          );
  }

  let status: string | null = null;
  if (query.isError) status = t('unavailable');
  else if (result) {
    status = t('observation', {
      epoch: format.number(result.observation_epoch, { useGrouping: false }),
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="pb-space-9 min-w-0">
      <div className="p-space-5 gap-space-5 bg-surface-raised border-border-subtle rounded-medium flex min-w-0 flex-col border">
        <header className="flex min-w-0 flex-col gap-2">
          <h2 id={`${id}-title`} className="type-title-md text-text-primary">
            {t('title')}
          </h2>
          <p className="type-body-small text-text-secondary">{t('scope')}</p>
        </header>
        <form
          onSubmit={lookup}
          aria-labelledby={`${id}-title`}
          className="flex min-w-0 flex-col gap-2"
        >
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <div className="min-w-0 flex-[1_1_16rem]">
              <Field
                ref={inputRef}
                name="action"
                label={t('action')}
                description={t('hint')}
                error={invalid ? t('invalid') : undefined}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  setInvalid(false);
                }}
                required
                maxLength={128}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <Button
              type="submit"
              pending={query.isFetching}
              pendingLabel={t('loading')}
            >
              {t('lookup')}
            </Button>
          </div>
        </form>
        <p
          role="status"
          className="type-body-small text-text-secondary empty:sr-only"
        >
          {status}
        </p>
        {result ? (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="border-border-subtle flex flex-wrap items-baseline justify-between gap-3 border-t pt-4">
              <div>
                <p className="type-label text-text-secondary">{t('share')}</p>
                <p className="type-title-xl text-text-primary tabular-nums">
                  {share}
                </p>
              </div>
              <Link
                href={`/cardano-governance-actions/${result.actionId}`}
                className={`type-label text-action-primary rounded-small underline underline-offset-4 ${focusRing}`}
              >
                {t('openAction')}
              </Link>
            </div>
            <div
              data-table-scroll
              role="region"
              aria-label={t('table')}
              tabIndex={0}
            >
              <table className="type-body-small w-full border-collapse">
                <caption className="sr-only">{t('table')}</caption>
                <thead className="type-label text-text-secondary">
                  <tr>
                    <th scope="col" className="py-2 text-start">
                      {t('category')}
                    </th>
                    <th scope="col" className="py-2 text-end">
                      {t('power')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, key]) => (
                    <tr key={key} className="border-border-subtle border-t">
                      <th
                        scope="row"
                        className="py-2 pe-2 text-start font-normal wrap-anywhere"
                      >
                        {t(label)}
                      </th>
                      <td className="w-px py-2 text-end font-mono whitespace-nowrap tabular-nums">
                        {result[key] === null
                          ? t('missing')
                          : adaValue(
                              lovelaceAdaValue(result[key]),
                              locale,
                              'full',
                              'signing',
                            )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="type-caption text-text-secondary">
              {t('automaticNote')}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
