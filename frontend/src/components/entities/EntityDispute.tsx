'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Field as UiField,
  FieldLabel,
  FieldDescription,
  FieldError,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { inputBase } from '@/components/ui/classes';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import {
  disputeSubjects,
  disputeLimits,
  entityDisputeSchema,
  type DisputeSubject,
  type EntityDisputeResult,
} from '@/lib/entityDispute';
import {
  entityDisputeEndpoint,
  postEntityDispute,
} from '@/services/requests/postEntityDispute';

type Errors = Partial<Record<'subject' | 'text' | 'email', boolean>>;
export function EntityDispute({
  slug,
  name,
  initialSubject,
}: {
  slug: string;
  name: string;
  initialSubject?: DisputeSubject;
}) {
  const t = useTranslations('entityDispute');
  const locale = useLocale();
  const common = useTranslations('entityProfile');
  const [subject, setSubject] = useState(initialSubject ?? '');
  const [text, setText] = useState('');
  const [email, setEmail] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [result, setResult] = useState<EntityDisputeResult | null>(null);
  const inFlight = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const receipt = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result?.status === 'sent') receipt.current?.focus();
  }, [result]);
  useEffect(() => {
    if (attempt) summary.current?.focus();
  }, [attempt]);

  useEffect(() => {
    if (retryAt === null) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  function clear(field: keyof Errors) {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = entityDisputeSchema.safeParse({ subject, text, email });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues)
        next[issue.path[0] as keyof Errors] = true;
      setErrors(next);
      setAttempt((previous) => previous + 1);
      setResult(null);
      return;
    }
    inFlight.current = true;
    setErrors({});
    setPending(true);
    setResult(null);
    try {
      const next = await postEntityDispute(slug, parsed.data, locale);
      setResult(next);
      setRemaining(
        next.status === 'rate-limited' ? next.retryAfterSeconds : null,
      );
      setRetryAt(
        next.status === 'rate-limited' && next.retryAfterSeconds !== null
          ? Date.now() + next.retryAfterSeconds * 1000
          : null,
      );
    } catch {
      setResult({ status: 'failed' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  function rateMessage(seconds: number | null): string {
    if (seconds === null) return t('rateUnknown');
    if (seconds === 0) return t('rateReady');
    return t('rateBody', { seconds });
  }
  const sent = result?.status === 'sent';
  const crumbs = [
    { label: common('home'), href: '/' },
    { label: common('directory'), href: entityDirectoryPath },
    { label: name, href: entityPath(slug) },
    { label: t('title') },
  ];
  return (
    <div className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <div className="[&_li:nth-child(-n+2)]:hidden md:[&_li:nth-child(-n+2)]:flex [&_li:nth-child(3)>[data-separator]]:hidden md:[&_li:nth-child(3)>[data-separator]]:inline">
        <Breadcrumbs items={crumbs} />
      </div>
      {sent ? (
        <section
          className="gap-space-4 flex max-w-2xl flex-col items-start"
          aria-labelledby="dispute-sent"
        >
          <h1
            id="dispute-sent"
            ref={receipt}
            tabIndex={-1}
            className="type-title-xl"
          >
            {t('sentTitle')}
          </h1>
          <p className="type-body text-text-secondary">{t('sentBody')}</p>
          <p className="type-body text-text-secondary">{t('unchanged')}</p>
          <p className="type-body text-text-primary">
            {t('reference')}{' '}
            <span className="wrap-anywhere" translate="no">
              {result.reference}
            </span>
          </p>
          <Button href={entityPath(slug)}>{t('back')}</Button>
        </section>
      ) : (
        <>
          <header className="gap-space-3 flex max-w-2xl flex-col">
            <h1 id="dispute-title" className="type-title-xl">
              {t('title')}
            </h1>
            <p className="type-body text-text-primary" translate="no">
              {name}
            </p>
            <p className="type-body text-text-secondary">{t('intro')}</p>
          </header>
          <div className="gap-space-8 grid items-start lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <form
              action={entityDisputeEndpoint(slug)}
              method="post"
              noValidate
              onSubmit={submit}
              aria-labelledby="dispute-title"
              className="gap-space-6 flex min-w-0 flex-col"
            >
              {Object.keys(errors).length ? (
                <div ref={summary} tabIndex={-1} data-dispute-errors>
                  <Alert kind="danger" title={t('errorsTitle')}>
                    {t('errorsBody')}
                  </Alert>
                </div>
              ) : null}
              {result?.status === 'failed' ? (
                <Alert kind="danger" title={t('failedTitle')}>
                  {t('failedBody')}
                </Alert>
              ) : null}
              {result?.status === 'rate-limited' ? (
                <div>
                  <span role="status" className="sr-only">
                    {t('rateTitle')} {rateMessage(result.retryAfterSeconds)}
                  </span>
                  <Alert kind="warning" title={t('rateTitle')} announce={false}>
                    {rateMessage(remaining)}
                  </Alert>
                </div>
              ) : null}
              <RadioGroup
                required
                label={t('subject')}
                name="subject"
                value={subject}
                disabled={pending}
                options={disputeSubjects.map((value) => ({
                  value,
                  label: t(`subjects.${value}`),
                }))}
                onValueChange={(value) => {
                  setSubject(value);
                  clear('subject');
                }}
                error={errors.subject ? t('subjectError') : undefined}
              />
              <UiField
                name="text"
                invalid={errors.text ? true : undefined}
                disabled={pending}
                className="gap-space-2 flex flex-col"
              >
                <FieldLabel className="type-label text-text-primary">
                  {t('text')}
                </FieldLabel>
                <Textarea
                  name="text"
                  required
                  rows={7}
                  maxLength={disputeLimits.text}
                  value={text}
                  onValueChange={(value) => {
                    setText(value);
                    clear('text');
                  }}
                  className={`${inputBase} rounded-medium px-space-3 py-space-2 h-auto min-h-40 resize-y`}
                />
                <FieldDescription className="type-body-small text-text-secondary">
                  {t('textHint')}
                </FieldDescription>
                {errors.text ? (
                  <FieldError
                    match
                    className="type-body-small text-status-danger"
                  >
                    {t('textError')}
                  </FieldError>
                ) : null}
              </UiField>
              <Field
                label={t('email')}
                name="email"
                type="email"
                required
                maxLength={disputeLimits.email}
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                disabled={pending}
                onValueChange={(value) => {
                  setEmail(value);
                  clear('email');
                }}
                description={t('emailHint')}
                error={errors.email ? t('emailError') : undefined}
              />
              <p className="type-body-small text-text-secondary">
                {t('required')}
              </p>
              <div className="gap-space-3 flex flex-wrap items-center">
                <OnlineButton
                  type="submit"
                  data-agent-confirm={t('send')}
                  pending={pending}
                  pendingLabel={t('sending')}
                >
                  {t('send')}
                </OnlineButton>
                {!pending ? (
                  <Button variant="text" href={entityPath(slug)}>
                    {t('cancel')}
                  </Button>
                ) : null}
              </div>
            </form>
            <aside className="lg:sticky-rail gap-space-3 border-border-subtle bg-surface-raised p-space-5 rounded-medium flex min-w-0 flex-col border">
              <h2 className="type-title-sm">{t('nextTitle')}</h2>
              <p className="type-body-small text-text-secondary">
                {t('nextBody')}
              </p>
              <p className="type-body-small text-text-secondary">
                {t('unchanged')}
              </p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
