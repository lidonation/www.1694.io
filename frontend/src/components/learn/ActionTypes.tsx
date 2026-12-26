import { useTranslations } from 'next-intl';
import { headerDestinations } from '@/components/layout/header.types';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Link } from '@/components/ui/Link';
import type { ActionTypeDefinition } from '@/lib/governanceActionTypes';
import { learnTrail } from '@/lib/pageTrails';

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What each type of governance action does, who votes on it and its effect. */
export function ActionTypes({
  definitions,
}: {
  definitions: readonly ActionTypeDefinition[];
}) {
  const t = useTranslations('actionTypesPage');
  return (
    <div className="py-space-6">
      <Breadcrumbs items={learnTrail(t('home'), t('learn'), t('title'))} />
      <article className="mt-space-5 text-text-primary max-w-[720px]">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body-large text-text-secondary mt-space-3">
          {t('lead')}
        </p>
        <div className="type-body mt-space-8 gap-space-8 flex flex-col wrap-anywhere">
          {definitions.map(({ type, name, what, votes, effect }) => (
            <section
              key={type}
              id={type}
              aria-labelledby={`${type}-title`}
              className="gap-space-3 flex scroll-mt-24 flex-col"
            >
              <h2 id={`${type}-title`} className="type-title-lg">
                {name}
              </h2>
              <p>{what}</p>
              <dl className="gap-space-3 flex flex-col">
                <Fact label={t('votesLabel')}>{votes}</Fact>
                <Fact label={t('effectLabel')}>{effect}</Fact>
              </dl>
            </section>
          ))}
        </div>
        <p className="type-body-small text-text-secondary mt-space-8">
          {t.rich('sources', {
            cip: (text) => (
              <Link
                inline
                href={`${headerDestinations.cip1694}#governance-actions`}
              >
                {text}
              </Link>
            ),
            constitution: (text) => (
              <Link inline href={headerDestinations.constitution}>
                {text}
              </Link>
            ),
          })}
        </p>
      </article>
    </div>
  );
}
