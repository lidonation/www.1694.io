'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Field } from '@/components/ui/Field';
import { SelectButton } from '@/components/ui/SelectButton';
import {
  type ApiParameter,
  requestsLeft,
  requestUrl,
  type TryItTarget,
} from './spec';

type Result =
  | { kind: 'failed'; url: string }
  | {
      kind: 'answer';
      url: string;
      status: number;
      left: number | null;
      body: string;
    };

/** The list needs a value for "leave it out", and no parameter accepts this one. */
const UNSET = '-';

/** Counts down from the clock, because the timers of a hidden tab slow down. */
function useCountdown() {
  const [wait, setWait] = useState<{ until: number; now: number } | null>(null);
  const seconds = wait
    ? Math.max(0, Math.ceil((wait.until - wait.now) / 1000))
    : 0;
  useEffect(() => {
    if (seconds === 0) return;
    const timer = setInterval(
      () => setWait((current) => current && { ...current, now: Date.now() }),
      250,
    );
    return () => clearInterval(timer);
  }, [seconds]);
  return {
    seconds,
    /** True from the start until the next request, also after it reached zero. */
    asked: wait !== null,
    start: (length: number) =>
      setWait({ until: Date.now() + length * 1000, now: Date.now() }),
    clear: () => setWait(null),
  };
}

function pretty(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/** Sends one request from the browser to the API of this deployment. */
export function TryIt({ base, target }: { base: string; target: TryItTarget }) {
  const t = useTranslations('apiDocsPage.tryIt');
  const locale = useLocale();
  const heading = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const wait = useCountdown();
  const { seconds } = wait;
  const set = (name: string) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || seconds > 0) return;
    const url = requestUrl(base, target, values);
    setPending(true);
    wait.clear();
    try {
      const answer = await fetch(url, {
        credentials: 'omit',
        // Ask the API each time: a copy the browser kept has an old `RateLimit`.
        cache: 'no-cache',
      });
      const body = pretty(await answer.text());
      const retryAfter = Number(answer.headers.get('Retry-After'));
      if (retryAfter > 0) wait.start(retryAfter);
      setResult({
        kind: 'answer',
        url,
        status: answer.status,
        left: requestsLeft(answer.headers.get('RateLimit')),
        body,
      });
    } catch {
      setResult({ kind: 'failed', url });
    } finally {
      setPending(false);
    }
  };

  // A 503 names a time to wait as well.
  const waitTitle = t(
    result?.kind === 'answer' && result.status === 429
      ? 'wait.limit'
      : 'wait.busy',
  );

  const input = (parameter: ApiParameter) => {
    const { name, required, schema } = parameter;
    if (schema?.enum)
      return (
        <div key={name} className="gap-space-2 flex flex-col items-start">
          <span aria-hidden="true" className="type-label" translate="no">
            {name}
          </span>
          <SelectButton
            label={name}
            value={values[name] || UNSET}
            onValueChange={(value) => set(name)(value === UNSET ? '' : value)}
            options={[
              { value: UNSET, label: t('unset') },
              ...schema.enum.map((value) => ({ value, label: value })),
            ]}
          />
        </div>
      );
    return (
      <Field
        key={name}
        label={<span translate="no">{name}</span>}
        name={name}
        required={required}
        autoComplete="off"
        spellCheck={false}
        placeholder={
          schema?.default === undefined ? undefined : String(schema.default)
        }
        value={values[name] ?? ''}
        // Spaces alone would pass for a value and call another endpoint.
        onChange={(event) => set(name)(event.target.value.trimStart())}
      />
    );
  };

  return (
    <section
      aria-labelledby={heading}
      lang={locale}
      className="rounded-large border-border-subtle bg-surface-raised p-space-4 gap-space-4 type-body text-text-primary font-primary my-space-3 flex min-w-0 flex-col border"
    >
      <h4 id={heading} className="type-label font-semibold">
        {t('title')}
      </h4>
      {/* Read out once for each answer, not on every second of the countdown. */}
      <p role="status" className="sr-only">
        {result?.kind === 'answer' &&
          t('answered', { status: String(result.status) })}
        {wait.asked && ` ${seconds > 0 ? waitTitle : t('wait.over')}`}
      </p>
      <form onSubmit={send} className="space-y-space-4">
        {target.parameters.length > 0 && (
          <div className="gap-space-3 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-end">
            {target.parameters.map(input)}
          </div>
        )}
        <Button
          type="submit"
          pending={pending}
          disabled={seconds > 0}
          focusableWhenDisabled
        >
          {wait.asked ? t('again') : t('send')}
        </Button>
      </form>
      {seconds > 0 && (
        <Alert kind="warning" title={waitTitle} announce={false}>
          {seconds < 120
            ? t('wait.seconds', { seconds })
            : t('wait.minutes', { minutes: Math.ceil(seconds / 60) })}
        </Alert>
      )}
      {result?.kind === 'failed' && (
        <Alert kind="danger" title={t('failed.title')}>
          {t('failed.body')}
        </Alert>
      )}
      {result?.kind === 'answer' && (
        <div className="space-y-space-2">
          <p className="type-body-small gap-x-space-3 flex flex-wrap justify-between">
            <span
              className={cx(
                'font-semibold',
                result.status < 400
                  ? 'text-status-success'
                  : 'text-status-danger',
              )}
            >
              {t('status', { status: String(result.status) })}
            </span>
            {result.left !== null && (
              <span className="text-text-secondary">
                {t('left', { count: result.left })}
              </span>
            )}
          </p>
          <p
            dir="ltr"
            translate="no"
            className="type-mono-small text-text-secondary wrap-anywhere"
          >
            {result.url}
          </p>
          <pre
            lang="en"
            dir="ltr"
            translate="no"
            tabIndex={0}
            role="region"
            aria-label={t('answer')}
            className={cx(
              'type-mono-small rounded-medium bg-surface-sunken p-space-3 max-h-96 overflow-auto',
              focusRing,
            )}
          >
            {result.body}
          </pre>
        </div>
      )}
    </section>
  );
}
