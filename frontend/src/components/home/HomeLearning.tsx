'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { govToolBase } from './govTool';
import './panels.css';

export function HomeLearning() {
  const t = useTranslations('homePanels');
  const govTool = govToolBase();
  const cards = [
    { title: 'about', body: 'aboutBody', href: routes.aboutDreps },
    { title: 'cip', body: 'cipBody', href: routes.cip1694 },
  ] as const;
  return (
    <div className="home-learning min-w-0">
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
              <article className="border-border-subtle bg-surface-raised rounded-large p-space-5 flex h-full min-w-0 flex-col border">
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
                <p className="type-label text-action-primary pt-space-4 mt-auto inline-flex items-center gap-1 underline underline-offset-4">
                  {t('read')}
                  <Icon name="arrow-right" size={16} />
                </p>
              </article>
            </LocaleLink>
          ))}
        </div>
      </section>
      <section
        aria-labelledby="home-govtool"
        className="home-govtool rounded-large p-space-5 mt-space-5 gap-space-4 grid"
        data-home-govtool=""
      >
        <div className="min-w-0">
          <div className="gap-space-3 flex items-center">
            <span className="home-govtool-mark rounded-small p-1">
              <Image src="/govtool/AppLogo.svg" alt="" width={38} height={34} />
            </span>
            <h2 id="home-govtool" className="type-title-sm text-text-primary">
              {t('govTitle')}
            </h2>
          </div>
          <p className="type-body text-text-secondary mt-space-3">
            {t('govBody')}
          </p>
        </div>
        <div className="home-govtool-action min-w-0">
          {govTool ? (
            <>
              <Button
                variant="secondary"
                href={govTool.href}
                external
                fullWidth
              >
                {t('govOpen')}
              </Button>
              <p className="type-caption text-text-secondary mt-space-2 wrap-anywhere">
                {t('govCaption', {
                  site: govTool.hostname,
                  network: CONFIGURED_NETWORK,
                })}
              </p>
            </>
          ) : (
            <p className="type-body-small text-text-secondary">
              {t('govUnavailable')}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
