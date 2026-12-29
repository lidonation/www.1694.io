'use client';

import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import './panels.css';

export function HomeLearning() {
  const t = useTranslations('homePanels');
  const registration = useTranslations('drepRegistration');
  const cards = [
    { title: 'about', body: 'aboutBody', href: routes.aboutDreps },
    { title: 'cip', body: 'cipBody', href: routes.cip1694 },
  ] as const;
  return (
    <div className="home-learning wide:sticky-rail min-w-0">
      <section aria-labelledby="home-learn" data-home-learn="">
        <h2
          id="home-learn"
          className="home-section-title type-title-lg text-text-primary"
        >
          {t('learn')}
        </h2>
        <div className="home-learn-cards mt-space-5 gap-space-4 grid">
          {cards.map((card) => (
            <LocaleLink
              key={card.title}
              href={card.href}
              className="home-learn-link"
            >
              <div className="home-learn-card border-border-subtle bg-surface-raised rounded-large p-space-5 flex h-full min-w-0 flex-col border">
                <h3 className="type-title-md text-text-primary">
                  {t(card.title)}
                </h3>
                <p className="type-body text-text-secondary mt-space-2">
                  {t(card.body)}
                </p>
                {card.title === 'cip' ? (
                  <p className="type-caption text-text-secondary mt-space-3">
                    {t('longRead')}
                  </p>
                ) : null}
                <p className="type-label text-action-primary pt-space-4 gap-space-1 mt-auto inline-flex items-center underline underline-offset-4">
                  {t('read')}
                  <Icon name="arrow-right" size={16} />
                </p>
              </div>
            </LocaleLink>
          ))}
        </div>
      </section>
      <section
        aria-labelledby="home-take-part"
        className="home-take-part rounded-large p-space-5 mt-space-5 gap-space-4 grid"
        data-home-take-part=""
      >
        <div className="min-w-0">
          <h2 id="home-take-part" className="type-title-sm text-text-primary">
            {t('takePart')}
          </h2>
          <p className="type-body text-text-secondary mt-space-3">
            {t('takePartBody')}
          </p>
        </div>
        <div className="gap-space-2 flex min-w-0 flex-wrap">
          <Button variant="secondary" href="/dreps/register">
            {registration('title')}
          </Button>
          <Button variant="secondary" href="/voting-center">
            {t('openVotingCenter')}
          </Button>
        </div>
      </section>
    </div>
  );
}
