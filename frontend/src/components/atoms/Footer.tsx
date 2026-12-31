'use client';
import { externalUrl } from '@/lib/external/urls';
import { readPublicEnv } from '@/lib/publicEnv';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { Logo } from '@/components/ui/Logo';
import { Container } from '@/components/layout/Container';
import { useSiteDisplay } from '@/components/layout/SiteDisplay';
import { FooterContributionRow } from '@/components/layout/FooterContributionRow';
import { TranslationFooterContributions } from '@/components/layout/TranslationFooterContributions';
import type { FooterContributions } from '@/components/layout/footerContributions';
import {
  footerExploreLinks,
  footerExternalUrls,
  lidoNationName,
  NOTES_FOOTER_ENABLED,
} from '@/components/layout/footer';

const Footer = ({
  contributions,
  showTranslationVolunteers = false,
  review,
}: {
  contributions?: FooterContributions;
  showTranslationVolunteers?: boolean;
  review?: ReactNode;
}) => {
  const t = useTranslations('footer');
  const { footerLinks } = useSiteDisplay();
  const version = readPublicEnv('releaseVersion');
  const build = readPublicEnv('buildNumber');
  const destinations = { ...footerExternalUrls, ...footerLinks };
  const externalGroups = [
    {
      key: 'elsewhere',
      links: [
        { label: 'GovTool', href: externalUrl('govtoolHome') },
        { label: 'Cardano', href: destinations.cardano },
        { label: 'Intersect', href: destinations.intersect },
        {
          label: 'Catalyst Explorer',
          href: destinations.catalystExplorer,
        },
      ],
    },
    {
      key: 'project',
      links: [
        { label: lidoNationName, href: destinations.lidoNation },
        {
          label: t('sourceCode'),
          href: destinations.sourceCode,
        },
        { label: t('support'), href: destinations.support },
      ],
    },
  ] as const;

  return (
    <footer data-theme="dark" className="site-footer">
      <Container>
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo variant="stacked" size={64} theme="dark" tone="white" />
            <p className="type-body-small">{t('siteLine')}</p>
          </div>
          <nav className="footer-explore" aria-label={t('explore')}>
            <h2 className="type-label">{t('explore')}</h2>
            <ul>
              {footerExploreLinks
                .filter(({ key }) => key !== 'notes' || NOTES_FOOTER_ENABLED)
                .map(({ key, href }) => (
                  <li key={key}>
                    <Link className="footer-link type-body-small" href={href}>
                      {t(key)}
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
          {externalGroups.map(({ key, links }) => (
            <nav key={key} aria-label={t(key)}>
              <h2 className="type-label">{t(key)}</h2>
              <ul>
                {links
                  .filter(({ href }) => href)
                  .map(({ label, href }) => (
                    <li key={label}>
                      <a
                        className="footer-link type-body-small"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {label}
                        <span aria-hidden="true">↗</span>
                      </a>
                    </li>
                  ))}
              </ul>
            </nav>
          ))}
          {review}
        </div>
        {showTranslationVolunteers ? (
          <TranslationFooterContributions contributions={contributions} />
        ) : contributions ? (
          <FooterContributionRow contributions={contributions} />
        ) : null}
        <div className="footer-closing type-caption">
          <p>{t('independence')}</p>
          {version && build ? <p>{t('release', { version, build })}</p> : null}
        </div>
      </Container>
    </footer>
  );
};

export default Footer;
