'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { locales } from '@/constants/locales';
import { urls } from '@/constants/urls';
import { translationSiteUrl } from './footer';
import { FooterContributionRow } from './FooterContributionRow';
import type { FooterContributions, FooterMetric } from './footerContributions';

const endpoint = () =>
  `${urls.baseServerUrl.replace(/\/$/, '')}/translation-volunteers`;
const targets = locales.variants.filter(
  (locale) => locale !== locales.defaultLocale,
);
const countsSchema = z.strictObject({
  de: z.int().nonnegative(),
  ja: z.int().nonnegative(),
  sw: z.int().nonnegative(),
  zh: z.int().nonnegative(),
  vi: z.int().nonnegative(),
});
const metricsSchema = z.union([
  z.strictObject({ state: z.literal('unavailable') }),
  z.strictObject({
    state: z.enum(['available', 'stale']),
    observedAt: z.iso.datetime(),
    counts: countsSchema,
  }),
]);
type Metrics = z.infer<typeof metricsSchema>;
const receiptSchema = z.strictObject({ received: z.literal(true) });

async function readMetrics(signal: AbortSignal): Promise<Metrics> {
  try {
    const response = await fetch(`${endpoint()}/metrics`, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    if (!response.ok) return { state: 'unavailable' };
    return metricsSchema.parse(await response.json());
  } catch {
    return { state: 'unavailable' };
  }
}

function VolunteerForm() {
  const t = useTranslations('footer.contribution.translations');
  const [username, setUsername] = useState('');
  const [locale, setLocale] = useState('');
  const [state, setState] = useState<
    'idle' | 'submitting' | 'failed' | 'limited' | 'received'
  >('idle');
  const sending = useRef(false);
  const receipt = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state === 'received') receipt.current?.focus();
  }, [state]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setState('submitting');
    try {
      const response = await fetch(endpoint(), {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, locale }),
        signal: AbortSignal.timeout(12_000),
      });
      if (response.status === 429) {
        setState('limited');
        return;
      }
      if (!response.ok) throw new Error('Signup failed');
      receiptSchema.parse(await response.json());
      setState('received');
      setUsername('');
      setLocale('');
    } catch {
      setState('failed');
    } finally {
      sending.current = false;
    }
  }

  return (
    <div className="space-y-space-3">
      <form
        hidden={state === 'received'}
        action={endpoint()}
        method="post"
        onSubmit={submit}
        className="space-y-space-3"
      >
        <p>{t('privacy')}</p>
        <p className="gap-x-space-4 gap-y-space-2 flex flex-wrap">
          <a className="underline" href={translationSiteUrl}>
            {t('register')}
          </a>
          <a
            className="underline"
            href="https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/main/docs/translating.md"
          >
            {t('reviewProcess')}
          </a>
        </p>
        <Field
          name="username"
          label={t('username')}
          required
          value={username}
          maxLength={150}
          pattern={String.raw`[\w.@+\-]{1,150}`}
          description={t('usernameHint')}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={state === 'submitting'}
          onChange={(event) => setUsername(event.target.value)}
        />
        <RadioGroup
          name="locale"
          label={t('language')}
          required
          value={locale}
          disabled={state === 'submitting'}
          onValueChange={setLocale}
          options={targets.map((value) => ({
            value,
            label: t(`languages.${value}`),
          }))}
        />
        <Button type="submit" disabled={state === 'submitting'}>
          {state === 'submitting'
            ? t('sending')
            : state === 'failed' || state === 'limited'
              ? t('retrySignup')
              : t('submit')}
        </Button>
      </form>
      <p role="status" tabIndex={-1} ref={receipt}>
        {state === 'received'
          ? t('received')
          : state === 'failed'
            ? t('failed')
            : state === 'limited'
              ? t('limited')
              : null}
      </p>
    </div>
  );
}

export function TranslationFooterContributions({
  contributions,
}: {
  contributions?: FooterContributions;
}) {
  const t = useTranslations('footer.contribution.translations');
  const format = useFormatter();
  const [metrics, setMetrics] = useState<Metrics>();
  const currentRequest = useRef<AbortController>(null);
  const refresh = useCallback(() => {
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    return readMetrics(controller.signal).then((result) => {
      if (!controller.signal.aborted) setMetrics(result);
    });
  }, []);
  useEffect(() => {
    void refresh();
    return () => currentRequest.current?.abort();
  }, [refresh]);

  const figures: FooterMetric[] = targets.map((locale) => {
    const label = t(`languages.${locale}`);
    if (!metrics) return { label, state: 'loading' };
    if (metrics.state === 'unavailable') return { label, state: 'unavailable' };
    return {
      label,
      state: metrics.state,
      value: format.number(metrics.counts[locale]),
      observedAt: metrics.observedAt,
    };
  });
  return (
    <FooterContributionRow
      contributions={{
        ...contributions,
        translations: {
          headline: {
            label: t('supported'),
            state: 'available',
            value: format.number(locales.variants.length),
          },
          description: t('source'),
          groups: [{ label: t('approved'), metrics: figures }],
          onRefresh: metrics ? refresh : undefined,
          dialog: <VolunteerForm />,
        },
      }}
    />
  );
}
