'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Field as UiField, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { cx, inputBase } from '@/components/ui/classes';
import { urls } from '@/constants/urls';
import type { FooterMetric } from './footerContributions';
import { FooterWithWallet } from './FooterWithWallet';

const endpoint = () =>
  `${urls.baseServerUrl.replace(/\/$/, '')}/footer/community-feedback`;
const metricsKey = ['footer-community-feedback'] as const;
const count = z.int().nonnegative();
const counts = z
  .object({
    total: count,
    open: count,
    closed: count,
    bug: count,
    feature: count,
  })
  .refine(
    (value) =>
      value.open + value.closed === value.total &&
      value.bug + value.feature === value.total,
  );
const metrics = z.union([
  z.object({
    state: z.enum(['disabled', 'unavailable']),
    followUpEnabled: z.boolean().optional(),
  }),
  z.object({
    state: z.enum(['available', 'stale']),
    counts,
    observedAt: z.iso.datetime(),
    followUpEnabled: z.boolean().optional(),
  }),
]);
const receipt = z
  .object({
    state: z.literal('confirmed'),
    iid: z.int().positive(),
    url: z
      .string()
      .regex(
        /^https:\/\/gitlab\.2lovelaces\.io\/[\w.-]+(?:\/[\w.-]+)+\/-\/(?:work_items|issues)\/[1-9]\d*$/,
      ),
  })
  .refine(({ iid, url }) => url.endsWith(`/${iid}`));
const result = z.union([
  receipt,
  z.object({ state: z.enum(['checking', 'retryable', 'missing']) }),
]);
type Phase =
  | 'idle'
  | 'sending'
  | 'checking'
  | 'retry-same'
  | 'failed'
  | 'limited'
  | 'invalid'
  | z.infer<typeof receipt>;
const fetchOptions = {
  credentials: 'omit',
  cache: 'no-store',
  redirect: 'error',
} as const;

async function post(path: string, data: object) {
  const response = await fetch(`${endpoint()}${path}`, {
    ...fetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 429) return { state: 'limited' } as const;
  if ([400, 409, 422].includes(response.status))
    return { state: 'invalid' } as const;
  if (!response.ok) throw new Error('Feedback outcome unavailable');
  return result.parse(await response.json());
}

const blank = { kind: 'bug', title: '', details: '', email: '' };
const emailSchema = z.email();
type Resend = { receiptId: string; resendKey: string };

function useFeedbackSubmission(
  onConfirmed: () => void,
  followUpEnabled: boolean,
) {
  const [form, setForm] = useState(blank);
  const [resend, setResend] = useState<Resend | null>(null);
  const resendKey = useRef<string>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [checks, setChecks] = useState(0);
  const [busy, setBusy] = useState(false);
  const id = useRef<string>(null);
  const running = useRef(false);
  const confirmed = useRef(onConfirmed);
  useEffect(() => {
    confirmed.current = onConfirmed;
  }, [onConfirmed]);

  function update(patch: Partial<typeof form>) {
    if (running.current || phase === 'checking' || phase === 'retry-same')
      return;
    id.current = null;
    resendKey.current = null;
    setForm((value) => ({ ...value, ...patch }));
    setPhase('idle');
  }

  function accept(value: Awaited<ReturnType<typeof post>>, lookup: boolean) {
    switch (value.state) {
      case 'confirmed':
        setPhase(value);
        if (id.current && resendKey.current)
          setResend({ receiptId: id.current, resendKey: resendKey.current });
        setForm(blank);
        resendKey.current = null;
        id.current = null;
        confirmed.current();
        break;
      case 'missing':
        setPhase(lookup ? 'retry-same' : 'checking');
        break;
      case 'retryable':
        setPhase('failed');
        break;
      case 'checking':
        setPhase('checking');
        break;
      default:
        if (!lookup) setPhase(value.state);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || phase === 'checking' || typeof phase === 'object')
      return;
    const email = followUpEnabled ? form.email.trim() : '';
    if (
      !form.title.trim() ||
      !form.details.trim() ||
      (email && !emailSchema.safeParse(email).success)
    ) {
      setPhase('invalid');
      return;
    }
    running.current = true;
    setPhase('sending');
    setChecks(0);
    try {
      id.current ??= crypto.randomUUID();
      const { kind, title, details } = form;
      if (email) resendKey.current ??= crypto.randomUUID();
      const value = await post('', {
        kind,
        title,
        details,
        receiptId: id.current,
        ...(email && resendKey.current
          ? { followUp: { email, resendKey: resendKey.current } }
          : {}),
      });
      if (phase === 'retry-same' && value.state === 'limited')
        setPhase('checking');
      else accept(value, false);
    } catch {
      setPhase(id.current ? 'checking' : 'failed');
    } finally {
      running.current = false;
    }
  }

  async function check() {
    if (running.current || !id.current) return;
    running.current = true;
    setBusy(true);
    try {
      accept(await post('/status', { receiptId: id.current }), true);
    } catch {
      // A lookup error does not prove that the original write failed.
    } finally {
      running.current = false;
      setBusy(false);
      setChecks((value) => value + 1);
    }
  }

  // Keep the draft and receipt together outside the dialog so dismissal is safe.
  const checker = useRef(check);
  useEffect(() => {
    checker.current = check;
  });
  useEffect(() => {
    if (phase !== 'checking' || checks >= 4) return;
    const timer = setTimeout(
      () => void checker.current(),
      checks === 0 ? 1500 : 8000,
    );
    return () => clearTimeout(timer);
  }, [phase, checks]);
  return {
    form,
    phase,
    busy,
    checks,
    resend,
    update,
    submit,
    check,
    reset: () => {
      setResend(null);
      setPhase('idle');
    },
  };
}

function FeedbackForm({
  submission,
  followUpEnabled,
}: {
  submission: ReturnType<typeof useFeedbackSubmission>;
  followUpEnabled: boolean;
}) {
  const t = useTranslations('footer.contribution.feedback');
  const { phase, form, busy, checks, resend, update, submit, check, reset } =
    submission;
  const [resendState, setResendState] = useState<
    'idle' | 'pending' | 'requested' | 'failed'
  >('idle');
  async function requestResend() {
    if (!resend || resendState === 'pending') return;
    setResendState('pending');
    try {
      const response = await fetch(`${endpoint()}/mail/resend`, {
        ...fetchOptions,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resend),
        signal: AbortSignal.timeout(12_000),
      });
      setResendState(response.ok ? 'requested' : 'failed');
    } catch {
      setResendState('failed');
    }
  }
  const message = useRef<HTMLParagraphElement>(null);
  const error =
    phase === 'failed' ||
    phase === 'invalid' ||
    phase === 'limited' ||
    phase === 'retry-same';
  const confirmed = typeof phase === 'object';
  useEffect(() => {
    if (error || confirmed) message.current?.focus();
  }, [error, confirmed, phase]);
  const locked =
    phase === 'checking' || phase === 'sending' || phase === 'retry-same';
  const titleInvalid = phase === 'invalid' && !form.title.trim();
  const detailsInvalid = phase === 'invalid' && !form.details.trim();

  if (confirmed)
    return (
      <div className="space-y-3">
        <p role="status" tabIndex={-1} ref={message}>
          {t('received')}
        </p>
        <p>
          <a className="underline" href={phase.url}>
            {t('issueLink', { iid: phase.iid })}
          </a>
        </p>
        {resend && (
          <div className="space-y-2">
            <p>{t('verifyHint')}</p>
            <Button
              type="button"
              variant="secondary"
              disabled={resendState === 'pending'}
              onClick={() => void requestResend()}
            >
              {t('resendEmail')}
            </Button>
            <p role="status">
              {resendState === 'requested'
                ? t('resendRequested')
                : resendState === 'failed'
                  ? t('mailFailed')
                  : null}
            </p>
          </div>
        )}
        <Button
          type="button"
          variant="text"
          onClick={() => {
            setResendState('idle');
            reset();
          }}
        >
          {t('reportAnother')}
        </Button>
      </div>
    );
  return (
    <form
      onSubmit={submit}
      method="post"
      action={endpoint()}
      className="space-y-3"
    >
      <p>{t('privacy')}</p>
      <RadioGroup
        name="kind"
        label={t('kind')}
        required
        horizontal
        disabled={locked}
        value={form.kind}
        onValueChange={(kind) => update({ kind })}
        options={[
          { value: 'bug', label: t('issue') },
          { value: 'feature', label: t('request') },
        ]}
      />
      <Field
        name="title"
        label={t('summary')}
        required
        maxLength={120}
        readOnly={locked}
        value={form.title}
        error={titleInvalid ? t('required') : undefined}
        onChange={(event) => update({ title: event.target.value })}
      />
      <UiField
        invalid={detailsInvalid || undefined}
        className="flex flex-col gap-1.5"
      >
        <FieldLabel className="type-label text-text-primary">
          {t('details')}
        </FieldLabel>
        <Textarea
          name="details"
          required
          rows={5}
          maxLength={4000}
          readOnly={locked}
          value={form.details}
          onChange={(event) => update({ details: event.target.value })}
          className={cx(inputBase, 'rounded-medium h-auto min-h-24 px-3 py-2')}
        />
        {detailsInvalid && (
          <FieldError match className="type-body-small text-status-danger">
            {t('required')}
          </FieldError>
        )}
      </UiField>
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
            phase === 'invalid' &&
            form.email.trim() &&
            !emailSchema.safeParse(form.email.trim()).success
              ? t('emailInvalid')
              : undefined
          }
          onChange={(event) => update({ email: event.target.value })}
        />
      )}
      <div role="status">
        {phase === 'checking'
          ? t('checking')
          : phase === 'sending'
            ? t('sending')
            : null}
      </div>
      {error && (
        <p role="alert" tabIndex={-1} ref={message}>
          {t(phase === 'retry-same' ? 'missing' : phase)}
        </p>
      )}
      {phase === 'checking' ? (
        checks >= 4 && (
          <Button type="button" disabled={busy} onClick={() => void check()}>
            {t('checkAgain')}
          </Button>
        )
      ) : (
        <Button type="submit" disabled={phase === 'sending'}>
          {t(error && phase !== 'invalid' ? 'retrySubmit' : 'submit')}
        </Button>
      )}
    </form>
  );
}

export function FooterWithFeedback() {
  const t = useTranslations('footer.contribution.feedback');
  const statusText = useTranslations('footer.contribution');
  const format = useFormatter();
  const query = useQuery({
    queryKey: metricsKey,
    queryFn: async ({ signal }) => {
      const response = await fetch(`${endpoint()}/metrics`, {
        ...fetchOptions,
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      });
      if (!response.ok) throw new Error('Feedback counts unavailable');
      return metrics.parse(await response.json());
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const data = query.data;
  const canSubmit = data !== undefined && data.state !== 'disabled';
  const followUpEnabled = data?.followUpEnabled === true;
  const submission = useFeedbackSubmission(() => {
    void query.refetch();
  }, followUpEnabled);
  function metric(
    key: keyof z.infer<typeof counts>,
    label: string,
  ): FooterMetric {
    if (query.isPending) return { label, state: 'loading' };
    if (!data || !('counts' in data)) return { label, state: 'unavailable' };
    return {
      label,
      state: query.isError || query.isFetching ? 'stale' : data.state,
      value: format.number(data.counts[key]),
      observedAt: data.observedAt,
    };
  }
  return (
    <FooterWithWallet
      showTranslationVolunteers
      contributions={{
        feedback: {
          headline: metric('total', t('submissions')),
          description: t('closureNote'),
          groups: [
            {
              label: t('byStatus'),
              metrics: [
                metric('open', t('open')),
                metric('closed', t('closed')),
              ],
            },
            {
              label: t('byType'),
              metrics: [
                metric('bug', t('bugs')),
                metric('feature', t('features')),
              ],
            },
          ],
          onRefresh: query.isPending
            ? undefined
            : async () => {
                await query.refetch({ throwOnError: true });
              },
          dialog: canSubmit ? (
            <FeedbackForm
              submission={submission}
              followUpEnabled={followUpEnabled}
            />
          ) : (
            <p role="status">
              {statusText(query.isPending ? 'loading' : 'unavailable')}
            </p>
          ),
        },
      }}
    />
  );
}
