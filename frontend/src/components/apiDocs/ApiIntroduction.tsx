import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { cx, focusRing } from '@/components/ui/classes';
import { CopyCode } from '@/components/ui/CopyCode';
import { Link } from '@/components/ui/Link';
import { Tabs } from '@/components/ui/Tabs';
import { learnTrail } from '@/lib/pageTrails';
import { PUBLIC_API_LIMITS } from '../../../../packages/public-api/src/limits';
import { firstAnswer, firstRequest, overLimit, unchanged } from './examples';

const [burst, day] = PUBLIC_API_LIMITS;

const languages = {
  curl: 'cURL',
  javascript: 'JavaScript',
  python: 'Python',
} as const;

const code = (text: ReactNode) => (
  <code
    dir="ltr"
    translate="no"
    className="type-mono-small rounded-small bg-surface-sunken px-space-1"
  >
    {text}
  </code>
);

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-space-2 min-w-0">
      <h2 className="type-title-md">{title}</h2>
      {children}
    </section>
  );
}

function Example({ title, children }: { title: string; children: string }) {
  return (
    <section className="space-y-space-2 min-w-0">
      <h2 className="type-label font-semibold">{title}</h2>
      <pre
        dir="ltr"
        translate="no"
        tabIndex={0}
        role="region"
        aria-label={title}
        className={cx(
          'type-mono-small rounded-medium border-border-subtle bg-surface-sunken p-space-3 overflow-x-auto border',
          focusRing,
        )}
      >
        {children}
      </pre>
    </section>
  );
}

/** The first section of the API page: how to start, the rules and the terms. */
export function ApiIntroduction({
  base,
  enabled,
}: {
  base: string;
  enabled: boolean;
}) {
  const t = useTranslations('apiDocsPage');
  const locale = useLocale();
  const requests = firstRequest(base);
  return (
    <article
      lang={locale}
      className="font-primary type-body text-text-primary gap-space-7 px-space-5 py-space-6 lg:px-space-7 grid min-w-0 wrap-anywhere xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]"
    >
      <div className="space-y-space-6 min-w-0">
        <Breadcrumbs items={learnTrail(t('home'), t('learn'), t('title'))} />
        <header className="space-y-space-3">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
        </header>
        {!enabled && (
          <Alert kind="warning" title={t('off.title')} announce={false}>
            {t('off.body')}
          </Alert>
        )}
        <div className="gap-space-6 grid md:grid-cols-2">
          <Block title={t('first.title')}>
            <p>{t.rich('first.address', { code, base: `${base}/v1` })}</p>
          </Block>
          <Block title={t('browser.title')}>
            <p>{t.rich('browser.any', { code })}</p>
            <p>{t.rich('browser.script', { code })}</p>
          </Block>
          <Block title={t('limits.title')}>
            <p>
              {t.rich('limits.rate', {
                code,
                burst: burst.requests,
                seconds: burst.seconds,
                day: day.requests,
                hours: day.seconds / 3600,
              })}
            </p>
            <p>{t.rich('limits.over', { code })}</p>
          </Block>
          <Block title={t('cache.title')}>
            <p>{t.rich('cache.keep', { code })}</p>
            <p>{t.rich('cache.again', { code })}</p>
          </Block>
          <Block title={t('paging.title')}>
            <p>{t.rich('paging.pages', { code })}</p>
            <p>{t.rich('paging.errors', { code })}</p>
          </Block>
          <Block title={t('fresh.title')}>
            <p>{t.rich('fresh.updated', { code })}</p>
          </Block>
          <Block title={t('values.title')}>
            <p>{t.rich('values.units', { code })}</p>
            <p>{t('values.untrusted')}</p>
          </Block>
          <Block title={t('stake.title')}>
            <p>{t('stake.body')}</p>
          </Block>
          <Block title={t('terms.title')}>
            <ul className="space-y-space-2 ps-space-5 marker:text-text-secondary list-disc">
              <li>{t('terms.beta')}</li>
              <li>
                {t.rich('terms.credit', {
                  link: (text) => (
                    <Link href="/" inline>
                      {text}
                    </Link>
                  ),
                })}
              </li>
              <li>{t.rich('terms.scope', { code })}</li>
              <li>{t('terms.notice')}</li>
            </ul>
          </Block>
          <Block title={t('changelog.title')}>
            <p>{t('changelog.about')}</p>
            <ul className="ps-space-5 marker:text-text-secondary list-disc">
              <li>{t('changelog.first', { version: '1.0.0' })}</li>
            </ul>
          </Block>
        </div>
      </div>
      <div className="space-y-space-6 min-w-0">
        <section className="space-y-space-3 min-w-0">
          <h2 className="type-label font-semibold">{t('examples.request')}</h2>
          <Tabs
            label={t('examples.language')}
            defaultValue="curl"
            tabs={(['curl', 'javascript', 'python'] as const).map(
              (language) => ({
                value: language,
                label: languages[language],
                content: (
                  <CopyCode
                    code={requests[language]}
                    label={languages[language]}
                    copyLabel={t('examples.copy')}
                    copiedLabel={t('examples.copied')}
                  />
                ),
              }),
            )}
          />
        </section>
        <Example title={t('examples.answer')}>
          {JSON.stringify(firstAnswer, null, 2)}
        </Example>
        <Example title={t('examples.unchanged')}>{unchanged(base)}</Example>
        <Example title={t('examples.overLimit')}>{overLimit}</Example>
        {enabled && (
          <Link href={`${base}/v1/openapi.json`} external>
            {t('examples.document')}
          </Link>
        )}
      </div>
    </article>
  );
}
