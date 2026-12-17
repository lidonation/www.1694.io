'use client';

import { useSyncExternalStore } from 'react';
import { PreferencesDialog } from '@/components/preferences/PreferencesDialog';
import { useLocale, useTranslations } from 'next-intl';
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuTrigger,
  NavigationMenuContent,
} from '@ui-sdk/react/navigation-menu';
import {
  Menu,
  MenuTrigger,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuItemIndicator,
} from '@ui-sdk/react/menu';
import { Tooltip, TooltipTrigger, TooltipContent } from '@ui-sdk/react/tooltip';
import { Link, usePathname } from '@/navigation';
import { WalletDropdown } from '@/components/molecules/WalletDropdown';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import { SliderMenu } from '@/components/organisms/SliderMenu';
import { Logo } from '@/components/ui/Logo';
import { Icon } from '@/components/ui/Icon';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { useTheme } from '@/hooks/useTheme';
import { locales } from '@/constants/locales';
import { languageNames, useShellLanguage } from '@/hooks/useShellLanguage';
import { headerDestinations as routes } from '@/components/layout/header.types';

const rowClass =
  'type-body text-text-primary hover:bg-state-hover ui-focus:outline-focus-ring data-highlighted:bg-state-hover flex min-h-11 items-center justify-between gap-4 rounded-small px-4 py-2 no-underline ui-focus:outline-2 ui-focus:-outline-offset-2';
const popupClass =
  'border-border-control bg-surface-raised rounded-medium z-50 w-55 max-w-[calc(100vw-2rem)] border p-2 shadow-lg';

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

const Header = () => {
  const t = useTranslations('shell');
  // Browser checks wait for this before interacting, so they act on hydrated
  // controls rather than server markup.
  const hydrated = useSyncExternalStore(subscribe, clientReady, serverReady);
  const locale = useLocale();
  const pathname = usePathname();
  const changeLanguage = useShellLanguage();
  const { isSaved, retry } = useTheme();
  const active = (path: string) =>
    pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));
  const proposalsActive =
    active(routes.offChain) || active(routes.onChain) || active(routes.surveys);
  const learnActive = pathname === routes.aboutDreps || active('/learn');

  function navLink(key: 'home' | 'dreps' | 'analytics' | 'pulse') {
    const href = routes[key];
    const current =
      key === 'dreps'
        ? active(routes.aboutDreps) && pathname !== routes.aboutDreps
        : active(href);
    const text = t(key);
    return (
      <NavigationMenuItem value={key}>
        <NavigationMenuLink
          render={<Link href={href} />}
          current={current}
          className="header-nav-item"
          aria-label={key === 'home' ? text : undefined}
          title={key === 'home' ? text : undefined}
        >
          {key === 'home' ? <Icon name="house" size={20} /> : text}
        </NavigationMenuLink>
      </NavigationMenuItem>
    );
  }

  function navMenu(
    key: 'proposals' | 'learn',
    current: boolean,
    items: Array<keyof typeof routes>,
  ) {
    return (
      <NavigationMenuItem value={key}>
        <NavigationMenuTrigger
          className="header-nav-item"
          aria-current={current ? 'page' : undefined}
        >
          {t(key)}
          <Icon name="chevron-down" size={16} />
        </NavigationMenuTrigger>
        <NavigationMenuContent
          side="bottom"
          align="start"
          sideOffset={4}
          className={popupClass}
        >
          <ul>
            {items.map((item) => (
              <li key={item}>
                <NavigationMenuLink
                  render={<Link href={routes[item]} />}
                  current={
                    item === 'aboutDreps'
                      ? pathname === routes.aboutDreps
                      : active(routes[item])
                  }
                  className={rowClass}
                >
                  {t(item)}
                </NavigationMenuLink>
              </li>
            ))}
          </ul>
        </NavigationMenuContent>
      </NavigationMenuItem>
    );
  }

  function languageMenu() {
    const options = locales.variants.map((value) => ({
      value,
      label: languageNames[value],
    }));
    const label = `${t('language')}: ${options.find((item) => item.value === locale)?.label}`;
    return (
      <Menu>
        <Tooltip type="label">
          <TooltipTrigger
            render={
              <MenuTrigger aria-label={label} className="header-icon-button" />
            }
          >
            <Icon name="languages" size={20} />
          </TooltipTrigger>
          <TooltipContent
            side="bottom"
            sideOffset={8}
            className="bg-surface-raised border-border-control type-caption rounded-small border px-2 py-1"
          >
            {label}
          </TooltipContent>
        </Tooltip>
        <MenuContent
          side="bottom"
          align="end"
          sideOffset={4}
          className={popupClass}
          aria-label={t('language')}
        >
          <p className="type-caption text-text-secondary px-4 py-2">{label}</p>
          <MenuRadioGroup value={locale} onValueChange={changeLanguage}>
            {options.map((item) => (
              <MenuRadioItem
                key={item.value}
                value={item.value}
                closeOnSelect
                className={`${rowClass} data-checked:bg-surface-sunken data-checked:font-semibold`}
              >
                <span lang={item.value}>{item.label}</span>
                <MenuItemIndicator>
                  <Icon name="check" size={16} />
                </MenuItemIndicator>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
    );
  }

  return (
    <header
      className="border-border-subtle bg-surface-raised text-text-primary border-b"
      data-header-hydrated={hydrated}
    >
      <div className="shell-container header-bar">
        <Link
          href="/"
          className="header-logo inline-flex items-center gap-1"
          aria-label={`1694.io ${t('beta')}`}
        >
          <Logo size={24} />
          <span className="header-logo-badge type-caption border-border-control text-text-secondary rounded-small border px-1.5 py-0.5">
            {t('beta')}
          </span>
        </Link>
        <div className="header-navigation">
          <NavigationMenu aria-label={t('navigation')} openOnHover={false}>
            <NavigationMenuList className="flex items-center gap-6">
              {navLink('home')}
              {navLink('dreps')}
              {navMenu('proposals', proposalsActive, [
                'offChain',
                'onChain',
                'surveys',
              ])}
              {navLink('analytics')}
              {navLink('pulse')}
              {navMenu('learn', learnActive, [
                'aboutDreps',
                'cip1694',
                'constitution',
              ])}
            </NavigationMenuList>
          </NavigationMenu>
        </div>
        <div className="header-actions">
          <GlobalSearch variant="header" />
          <div className="header-preference">{languageMenu()}</div>
          <NotificationDrawer />
          <WalletDropdown />
          <div className="header-mobile-trigger">
            <SliderMenu />
          </div>
        </div>
      </div>
      <PreferencesDialog />
      {!isSaved && (
        <div role="status" className="type-caption shell-container">
          {t('preferencesNotSaved')}{' '}
          <button type="button" onClick={retry} className="underline">
            {t('retry')}
          </button>
        </div>
      )}
    </header>
  );
};

export { Header };
