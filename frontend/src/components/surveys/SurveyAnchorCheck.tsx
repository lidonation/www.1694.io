'use client';

import { useId, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { checkSurveyAnchor } from '@/services/requests/surveyLinks';

const checks = [
  'hash',
  'context',
  'kind',
  'survey',
  'surveyIndex',
  'endEpoch',
] as const;
const badge = { pass: 'success', fail: 'danger', not_yet: 'neutral' } as const;

export function SurveyAnchorCheck() {
  const t = useTranslations('surveyLinks');
  const heading = useId();
  const result = useMutation({ mutationFn: checkSurveyAnchor });
  const [invalidAction, setInvalidAction] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (result.isPending) return;
    const form = new FormData(event.currentTarget);
    const url = String(form.get('url') ?? '').trim();
    const hash = String(form.get('hash') ?? '').trim();
    const actionId = String(form.get('actionId') ?? '').trim();
    if (actionId && !canonicalGovernanceActionId(actionId)) {
      result.reset();
      setInvalidAction(true);
      event.currentTarget
        .querySelector<HTMLInputElement>('[name="actionId"]')
        ?.focus();
      return;
    }
    result.mutate({
      url,
      ...(hash && { hash }),
      ...(actionId && { actionId }),
    });
  }
  return (
    <section aria-labelledby={heading} className="space-y-space-4">
      <h2 id={heading} className="type-title-sm">
        {t('check')}
      </h2>
      <p className="text-text-secondary">{t('checkHelp')}</p>
      <form
        className="space-y-space-4"
        onSubmit={submit}
        onChange={() => {
          if (!result.isPending) result.reset();
        }}
      >
        <fieldset disabled={result.isPending} className="space-y-space-4">
          <Field
            name="url"
            type="url"
            required
            maxLength={2048}
            label={t('url')}
            autoComplete="off"
          />
          <Field
            name="hash"
            label={t('hash')}
            description={t('hashHelp')}
            pattern="[0-9a-fA-F]{64}"
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
          />
          <Field
            name="actionId"
            label={t('actionId')}
            description={t('actionHelp')}
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
            error={invalidAction ? t('invalidAction') : undefined}
            onChange={() => setInvalidAction(false)}
          />
          <Button type="submit" disabled={result.isPending}>
            {t('runCheck')}
          </Button>
        </fieldset>
      </form>
      <p role="status" className="empty:hidden">
        {result.isPending ? t('checking') : result.data ? t('checked') : ''}
      </p>
      {result.isError && (
        <Alert kind="danger" title={t('checkUnavailable')}>
          {t('tryAgain')}
        </Alert>
      )}
      {result.data && (
        <ul className="divide-border-subtle divide-y">
          {checks.map((check) => {
            const line = result.data[check];
            return (
              <li key={check} className="space-y-space-1 py-space-3">
                <div className="gap-space-2 flex flex-wrap items-center">
                  <span className="type-label">{t(`checks.${check}`)}</span>
                  <Badge kind={badge[line.status]}>
                    {t(`status.${line.status}`)}
                  </Badge>
                </div>
                {line.status !== 'pass' && (
                  <p className="text-text-secondary wrap-anywhere">
                    {line.message}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
