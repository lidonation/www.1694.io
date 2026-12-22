'use client';

import { useTranslations } from 'next-intl';
import {
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuLinkIcon,
  NavigationMenuTrigger,
} from '@ui-sdk/react/navigation-menu';
import { Icon } from '@/components/ui/Icon';
import { Link, usePathname } from '@/navigation';
import {
  currentExploreDestination,
  exploreDestinations,
  exploreGroups,
  exploreIcons,
  exploreLabels,
  exploreOwnPages,
  type ExploreDestination,
} from './explore';
import { PulsePreview } from './PulsePreview';

/** Destinations the header's other entries already mark as current. */
const markedElsewhere = new Set<ExploreDestination>([
  'home',
  'dreps',
  'register',
  'notes',
  'offChain',
  'onChain',
  'surveys',
  'analytics',
  'drepAnalytics',
  'actionAnalytics',
  'delegationAnalytics',
  'votingBodies',
]);

export function ExploreMenu() {
  const t = useTranslations();
  const current = currentExploreDestination(usePathname());

  function link(key: ExploreDestination) {
    return (
      <li key={key}>
        <NavigationMenuLink
          render={<Link href={exploreDestinations[key]} />}
          current={current === key}
          className="explore-link"
        >
          <NavigationMenuLinkIcon className="explore-link-icon">
            <Icon name={exploreIcons[key]} size={20} />
          </NavigationMenuLinkIcon>
          {t(exploreLabels[key])}
        </NavigationMenuLink>
      </li>
    );
  }

  return (
    <NavigationMenuItem value="explore">
      <NavigationMenuTrigger
        className="header-nav-item"
        aria-current={
          current && !markedElsewhere.has(current) ? 'page' : undefined
        }
      >
        {t('footer.explore')}
        <Icon name="chevron-down" size={16} />
      </NavigationMenuTrigger>
      <NavigationMenuContent
        anchor="[data-site-header]"
        side="bottom"
        align="center"
        sideOffset={0}
        collisionPadding={0}
        className="explore-panel"
      >
        <div className="shell-container explore-grid">
          <section className="explore-pulse" aria-labelledby="explore-pulse">
            <h2 id="explore-pulse" className="explore-pulse-title">
              <Icon name="activity" size={24} />
              {t('shell.pulse')}
            </h2>
            <p className="text-text-secondary">
              {t('shell.exploreMenu.pulseBody')}
            </p>
            <PulsePreview />
            <NavigationMenuLink
              render={<Link href={exploreDestinations.pulse} />}
              current={current === 'pulse'}
              className="explore-pulse-link"
            >
              {t('shell.exploreMenu.openPulse')}
              <Icon name="arrow-right" size={16} />
            </NavigationMenuLink>
          </section>
          {exploreGroups.map(({ key, label, items }) => (
            <section key={key} aria-labelledby={`explore-${key}`}>
              <h2 id={`explore-${key}`} className="explore-heading">
                {t(label)}
              </h2>
              <ul>{items.map(link)}</ul>
            </section>
          ))}
        </div>
        <section
          className="explore-own-pages"
          aria-label={t(exploreOwnPages.label)}
        >
          <ul className="shell-container">{exploreOwnPages.items.map(link)}</ul>
        </section>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
}
