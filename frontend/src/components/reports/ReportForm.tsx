'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Field as UiField, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Link } from '@/components/ui/Link';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { cx, inputBase } from '@/components/ui/classes';
import { statusClasses } from '@/components/ui/statusClasses';
import { useOpenWork } from '@/components/roadmap/projectActivity';
import { readTotals, reportTotalsKey, send } from './reportApi';
import { similarWork } from './similarWork';
import { Turnstile } from './Turnstile';
import { validEmail, validPage, type Report } from './useReport';

export const useReportTotals = () =>
  useQuery({
    queryKey: reportTotalsKey,
    queryFn: ({ signal }) => readTotals(signal),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });

function LongField({
  label,
  error,
  ...props
}: {
  label: string;
  error?: ReactNode;
  name: string;
  required?: boolean;
  rows: number;
  maxLength: number;
  readOnly: boolean;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { onValueChange, ...rest } = props;
  return (
    <UiField
      invalid={error ? true : undefined}
      className="gap-space-2 flex flex-col"
    >
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      <Textarea
        {...rest}
        onChange={(event) => onValueChange(event.target.value)}
        className={cx(inputBase, 'rounded-medium px-space-3 py-space-2 h-auto')}
      />
      {error && (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      )}
    </UiField>
  );
}

function ReportReceipt({ report }: { report: Report }) {
  const t = useTranslations('footer.contribution.feedback');
  const { phase, resend, reset } = report;
  const [state, setState] = useState<
    'idle' | 'pending' | 'requested' | 'failed'
  >('idle');
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current?.focus(), []);
  if (typeof phase !== 'object') return null;

  async function requestResend() {
    if (!resend || state === 'pending') return;
    setState('pending');
    try {
      const response = await send('/mail/resend', resend);
      setState(response.ok ? 'requested' : 'failed');
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="space-y-space-3">
      <p role="status" tabIndex={-1} ref={message}>
        {t('received', { iid: String(phase.iid) })}
      </p>
      <p>
        {phase.url ? (
          <Link href={phase.url} external>
            {t('issueLink', { iid: String(phase.iid) })}
          </Link>
        ) : (
          t('reviewing')
        )}
      </p>
      {resend && (
        <div className="space-y-space-2">
          <p>{t('verifyHint')}</p>
          <Button
            type="button"
            variant="secondary"
            disabled={state === 'pending'}
            onClick={() => void requestResend()}
          >
            {t('resendEmail')}
          </Button>
          <p role="status">
            {state === 'requested' && t('resendRequested')}
            {state === 'failed' && t('mailFailed')}
          </p>
        </div>
      )}
      <Button type="button" variant="text" onClick={reset}>
        {t('reportAnother')}
      </Button>
    </div>
  );
}

function SimilarWork({ summary }: { summary: string }) {
  const t = useTranslations('footer.contribution.feedback');
  const { data } = useOpenWork(summary.trim().length > 3);
  const similar = similarWork(summary, data?.data ?? []);
  return (
    <div aria-live="polite">
      {similar.length > 0 && (
        <>
          <p className="type-label text-text-primary">{t('similar')}</p>
          <ul className="space-y-space-1 ps-space-5 pt-space-1 list-disc">
            {similar.map(({ title, url }) => (
              <li key={url}>
                <Link href={url} external>
                  <span lang="en">{title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ReportForm({ report }: { report: Report }) {
  const t = useTranslations('footer.contribution.feedback');
  const { data } = useReportTotals();
  const followUpEnabled = data?.followUpEnabled === true;
  const { form, phase, retryProblem, access, update } = report;
  const message = useRef<HTMLDivElement>(null);
  const progress = phase === 'checking' || phase === 'sending';
  const error =
    typeof phase === 'string' && phase !== 'idle' && !progress ? phase : null;
  useEffect(() => {
    if (error) message.current?.focus();
  }, [error, phase, retryProblem]);

  if (typeof phase === 'object') return <ReportReceipt report={report} />;

  const locked = progress || phase === 'retry-same';
  const invalid = phase === 'invalid';
  const required = (value: string) =>
    invalid && !value.trim() ? t('required') : undefined;
  const question = form.kind === 'bug' ? 'Bug' : 'Feature';
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void report.submit(followUpEnabled);
      }}
      className="space-y-space-4"
    >
      <RadioGroup
        name="kind"
        label={t('kind')}
        required
        cards
        disabled={locked}
        value={form.kind}
        onValueChange={(kind) => update({ kind })}
        options={[
          { value: 'bug', label: t('issue'), description: t('issueHint') },
          {
            value: 'feature',
            label: t('request'),
            description: t('requestHint'),
          },
        ]}
      />
      <Field
        name="title"
        label={t('summary')}
        required
        maxLength={120}
        readOnly={locked}
        value={form.title}
        error={required(form.title)}
        onChange={(event) => update({ title: event.target.value })}
      />
      <SimilarWork summary={form.title} />
      <LongField
        name="details"
        label={t(`details${question}`)}
        required
        rows={5}
        maxLength={4000}
        readOnly={locked}
        value={form.details}
        error={required(form.details)}
        onValueChange={(details) => update({ details })}
      />
      <LongField
        name="more"
        label={t(`more${question}`)}
        rows={3}
        maxLength={2000}
        readOnly={locked}
        value={form.more}
        onValueChange={(more) => update({ more })}
      />
      <Field
        name="page"
        label={t('page')}
        maxLength={500}
        placeholder="https://1694.io/…"
        autoComplete="off"
        readOnly={locked}
        value={form.page}
        error={invalid && !validPage(form.page) ? t('pageInvalid') : undefined}
        onChange={(event) => update({ page: event.target.value })}
      />
      {followUpEnabled && (
        <Field
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          label={t('email')}
          description={t('emailPrivacy')}
          readOnly={locked}
          value={form.email}
          error={
            invalid && form.email.trim() && !validEmail(form.email)
              ? t('emailInvalid')
              : undefined
          }
          onChange={(event) => update({ email: event.target.value })}
        />
      )}
      {/* People never see or reach this field; scripts fill it. */}
      <input
        type="text"
        name="report-website"
        aria-hidden="true"
        tabIndex={-1}
        autoComplete="off"
        className="sr-only"
        value={form.website}
        onChange={(event) => update({ website: event.target.value })}
      />
      <p className="text-text-secondary">
        {t('privacy')} {t('secrets')}
      </p>
      {typeof access === 'object' && !progress && (
        <Turnstile
          key={report.attempt}
          siteKey={access.siteKey}
          onToken={report.setToken}
          onUnavailable={report.verificationFailed}
        />
      )}
      <div role="status">{progress && t(phase)}</div>
      {error && (
        <div
          role="alert"
          tabIndex={-1}
          ref={message}
          className={cx(
            statusClasses.danger,
            'rounded-medium text-text-primary px-space-3 py-space-2 border',
          )}
        >
          {t(error === 'retry-same' ? 'missing' : error)}
          {retryProblem && <p className="mt-space-1">{t(retryProblem)}</p>}
        </div>
      )}
      {access === 'unavailable' && !progress && (
        <div role="alert" className="space-y-space-2">
          <p>{t('accessUnavailable')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void report.loadAccess()}
          >
            {t('tryAgain')}
          </Button>
        </div>
      )}
      {phase === 'checking' ? (
        report.checks >= 4 && (
          <Button
            type="button"
            disabled={report.busy}
            onClick={() => void report.check()}
          >
            {t('checkAgain')}
          </Button>
        )
      ) : (
        <OnlineButton
          type="submit"
          disabled={phase === 'sending' || typeof access === 'string'}
        >
          {t(error && !invalid ? 'retrySubmit' : 'submit')}
        </OnlineButton>
      )}
    </form>
  );
}
