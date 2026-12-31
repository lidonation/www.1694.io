import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { CopyCode } from '@/components/ui/CopyCode';
import { Link } from '@/components/ui/Link';
import { learnTrail } from '@/lib/pageTrails';
import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import {
  MCP_CALL_TIMEOUT_MS,
  MCP_REQUESTS_PER_WINDOW,
  MCP_WINDOW_MS,
} from '../../../../packages/agent-tools/src/mcp-limits';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { AgentSetup } from './AgentSetup';

/** The first sentence says what a tool is for; the rest instructs the agent. */
export const toolSummary = (description: string) =>
  /^[^]*?\.(?=\s+[A-Z]|$)/.exec(description)?.[0] ?? description;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-space-3">
      <h2 className="type-title-lg">{title}</h2>
      {children}
    </section>
  );
}

function Items({ children }: { children: string[] }) {
  return (
    <ul className="space-y-space-2 ps-space-6 marker:text-text-secondary list-disc">
      {children.map((item) => (
        <li key={item} className="ps-space-1">
          {item}
        </li>
      ))}
    </ul>
  );
}

/**
 * How to connect an AI app to the public MCP server. A server component, so
 * the catalogue it lists is not downloaded by visitors.
 */
export function AgentsPage({
  address,
  enabled,
}: {
  address: string;
  enabled: boolean;
}) {
  const t = useTranslations('agentsPage');
  const windowSeconds = MCP_WINDOW_MS / 1000;
  return (
    <div className="py-space-6">
      <Breadcrumbs items={learnTrail(t('home'), t('learn'), t('title'))} />
      <article className="text-text-primary mt-space-5 space-y-space-8 max-w-[720px] wrap-anywhere">
        <header className="space-y-space-3">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
        </header>
        {!enabled && (
          <Alert kind="warning" title={t('off.title')} announce={false}>
            {t('off.body')}
          </Alert>
        )}
        <Section title={t('address.title')}>
          <p>{t('address.body')}</p>
          <CopyCode
            code={address}
            label={t('address.title')}
            copyLabel={t('address.copy')}
            copiedLabel={t('copied')}
          />
        </Section>
        <Section title={t('setup.title')}>
          <AgentSetup address={address} />
          <p className="type-body-small text-text-secondary">
            {t.rich('api', {
              link: (text) => (
                <Link href="/learn/api" inline>
                  {text}
                </Link>
              ),
            })}
          </p>
        </Section>
        <Section title={t('ask.title')}>
          <Items>
            {(['1', '2', '3'] as const).map((key) => t(`ask.items.${key}`))}
          </Items>
        </Section>
        <Section title={t('tools.title')}>
          <p>{t('tools.lead', { count: catalogue.length })}</p>
          <dl lang="en" className="border-border-subtle border-b">
            {catalogue.map(({ name, description }) => (
              <div
                key={name}
                className="border-border-subtle py-space-3 border-t"
              >
                <dt translate="no" className="type-mono-small font-semibold">
                  {name}
                </dt>
                <dd className="type-body-small text-text-secondary mt-space-1">
                  {toolSummary(description)}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
        <Section title={t('cannot.title')}>
          <Items>
            {(['write', 'private', 'people'] as const).map((key) =>
              t(`cannot.items.${key}`),
            )}
          </Items>
        </Section>
        <Section title={t('limits.title')}>
          <Items>
            {[
              t('limits.items.rate', {
                count: MCP_REQUESTS_PER_WINDOW,
                seconds: windowSeconds,
              }),
              t('limits.items.size', { count: MAX_RESULT_CHARACTERS }),
              t('limits.items.time', { seconds: MCP_CALL_TIMEOUT_MS / 1000 }),
            ]}
          </Items>
        </Section>
        <Section title={t('trust.title')}>
          <p>{t('trust.body')}</p>
        </Section>
        <Section title={t('privacy.title')}>
          <Items>
            {[
              t('privacy.items.content'),
              t('privacy.items.count'),
              t('privacy.items.address', { seconds: windowSeconds }),
              t('privacy.items.app'),
            ]}
          </Items>
        </Section>
      </article>
    </div>
  );
}
