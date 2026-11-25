'use client';

import { useState } from 'react';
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
import { Link, usePathname, useRouter } from '@/navigation';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import { SliderMenu } from '@/components/organisms/SliderMenu';
import { Logo } from '@/components/ui/Logo';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useTheme } from '@/hooks/useTheme';
import { locales } from '@/constants/locales';
import { PREFERENCES_KEY, type ThemePreference } from '@/lib/theme/types';
import { headerDestinations as routes } from '@/components/layout/header.types';

const languageNames = {
  en: 'English',
  de: 'Deutsch',
  ja: '日本語',
  sw: 'Kiswahili',
  zh: '简体中文',
  vi: 'Tiếng Việt',
};
const themeIcons = { light: 'sun', dark: 'moon', system: 'monitor' } as const;
const rowClass =
  'type-body text-text-primary hover:bg-state-hover ui-focus:outline-focus-ring data-highlighted:bg-state-hover flex min-h-11 items-center justify-between gap-4 rounded-small px-4 py-2 no-underline ui-focus:outline-2 ui-focus:-outline-offset-2';
const popupClass =
  'border-border-control bg-surface-raised rounded-medium z-50 w-55 max-w-[calc(100vw-2rem)] border p-2 shadow-lg';

const Header = () => {
  const t = useTranslations('shell');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const {
    wallet: { isConnected, isConnecting },
  } = useWallet();
  const { openModal } = useModals();
  const { theme, setTheme, isSaved, retry } = useTheme();
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const active = (path: string) =>
    pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));
  const proposalsActive = active(routes.offChain) || active(routes.onChain);
  const learnActive = pathname === routes.aboutDreps || active('/learn');

  function changeLanguage(value: string) {
    if (!locales.variants.some((language) => language === value)) return;
    let preferences: Record<string, unknown> = { v: 1 };
    try {
      const stored = JSON.parse(
        localStorage.getItem(PREFERENCES_KEY) || 'null',
      );
      if (stored?.v === 1 && !Array.isArray(stored)) preferences = stored;
    } catch {}
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ ...preferences, language: value }),
      );
    } catch {}
    router.replace(
      `${pathname}${window.location.search}${window.location.hash}`,
      { locale: value },
    );
  }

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

  function choiceMenu(kind: 'language' | 'theme') {
    const selected = kind === 'language' ? locale : theme;
    const options =
      kind === 'language'
        ? locales.variants.map((value) => ({
            value,
            label: languageNames[value],
          }))
        : (['light', 'dark', 'system'] as const).map((value) => ({
            value,
            label: t(value),
          }));
    const label = `${t(kind)}: ${options.find((item) => item.value === selected)?.label}`;
    return (
      <Menu>
        <Tooltip type="label">
          <TooltipTrigger
            render={
              <MenuTrigger aria-label={label} className="header-icon-button" />
            }
          >
            <Icon
              name={kind === 'language' ? 'languages' : themeIcons[theme]}
              size={20}
            />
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
          aria-label={t(kind)}
        >
          <p className="type-caption text-text-secondary px-4 py-2">{label}</p>
          <MenuRadioGroup
            value={selected}
            onValueChange={(value) =>
              kind === 'language'
                ? changeLanguage(value)
                : setTheme(value as ThemePreference)
            }
          >
            {options.map((item) => (
              <MenuRadioItem
                key={item.value}
                value={item.value}
                closeOnSelect
                className={`${rowClass} data-checked:bg-surface-sunken data-checked:font-semibold`}
              >
                <span lang={kind === 'language' ? item.value : undefined}>
                  {item.label}
                </span>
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
    <header className="border-border-subtle bg-surface-raised text-text-primary border-b">
      <div className="shell-container header-bar">
        <Link href="/" className="header-logo" aria-label="1694.io">
          <Logo size={24} />
        </Link>
        <div className="header-navigation">
          <NavigationMenu aria-label={t('navigation')} openOnHover={false}>
            <NavigationMenuList className="flex items-center gap-6">
              {navLink('home')}
              {navLink('dreps')}
              {navMenu('proposals', proposalsActive, ['offChain', 'onChain'])}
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
          <div className="header-preference">{choiceMenu('language')}</div>
          <div className="header-preference">{choiceMenu('theme')}</div>
          <NotificationDrawer
            renderTrigger={(props) => (
              <IconButton
                {...props}
                icon="bell"
                label={t('notifications')}
                tooltipSide="bottom"
              />
            )}
          />
          {isConnected ? (
            <WalletInfoCard
              test_name="header"
              renderTrigger={(props) => (
                <span className="header-wallet-connected">
                  <IconButton
                    {...props}
                    icon="wallet"
                    label={t('wallet')}
                    tooltipSide="bottom"
                  />
                </span>
              )}
            />
          ) : (
            <IconButton
              icon={isConnecting ? 'loader-circle' : 'wallet'}
              label={isConnecting ? t('connecting') : t('wallet')}
              tooltipSide="bottom"
              disabled={isConnecting}
              data-testid="header-connect-wallet-button"
              onClick={() => openModal(ModalType.LOGIN)}
            />
          )}
          <div className="header-mobile-trigger">
            <IconButton
              icon="menu"
              label={t('menu')}
              tooltipSide="bottom"
              aria-expanded={isMobileDrawerOpen}
              onClick={() => setIsMobileDrawerOpen(true)}
            />
          </div>
        </div>
      </div>
      {!isSaved && (
        <div role="status" className="type-caption shell-container">
          {t('themeNotSaved')}{' '}
          <button type="button" onClick={retry} className="underline">
            {t('retry')}
          </button>
        </div>
      )}
      {isMobileDrawerOpen && (
        <SliderMenu
          isOpen={isMobileDrawerOpen}
          handleClose={() => setIsMobileDrawerOpen(false)}
        />
      )}
    </header>
  );
};

export { Header };
