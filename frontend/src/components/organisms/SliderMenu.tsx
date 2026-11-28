'use client';

import { useEffect, useState } from 'react';
import { Button as UiButton } from '@ui-sdk/react/button';
import { useLocale, useTranslations } from 'next-intl';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { Link, usePathname } from '@/navigation';
import { CONFIGURED_NETWORK_ID, urls } from '@/constants/urls';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { ExternalMark } from '@/components/ui/ExternalMark';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useShellLanguage, languageNames } from '@/hooks/useShellLanguage';
import { useTheme } from '@/hooks/useTheme';
import {
  mobileDestinations as routes,
  mobileGroups,
  mobileElsewhere,
  type MobileDestination,
} from '@/components/layout/mobile-menu.types';
import {
  MobileMenuAccount,
  MobileMenuNotifications,
} from '@/components/layout/MobileMenuAccount';
import type { ThemePreference } from '@/lib/theme/types';

export function SliderMenu() {
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const changeLanguage = useShellLanguage();
  const { theme, setTheme, isSaved, retry } = useTheme();
  const {
    wallet: { isConnected, isConnecting },
  } = useWallet();
  const { openModal } = useModals();
  const [open, setOpen] = useState(false);
  const [openedPath, setOpenedPath] = useState(pathname);
  const active = (key: MobileDestination) => {
    const href = routes[key];
    if (key === 'dreps') return pathname.startsWith(`${routes.aboutDreps}/`);
    return key === 'home' || key === 'aboutDreps'
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
  };
  const initialGroup = mobileGroups.proposals.some(active)
    ? 'proposals'
    : 'learn';

  useEffect(() => {
    if (pathname === openedPath) return;
    const timer = window.setTimeout(() => setOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname, openedPath]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function navLink(key: MobileDestination, nested = false, secondary = false) {
    return (
      <UiButton
        key={key}
        render={<Link href={routes[key]} />}
        onClick={() => setOpen(false)}
        aria-current={active(key) ? 'page' : undefined}
        className={`mobile-menu-row ${nested ? 'mobile-menu-child' : ''} ${secondary ? 'mobile-menu-secondary' : ''}`}
      >
        {key === 'home' && <Icon name="house" size={20} />}
        {t(key)}
      </UiButton>
    );
  }
  function group(key: keyof typeof mobileGroups) {
    return (
      <AccordionItem value={key}>
        <AccordionHeader>
          <AccordionTrigger
            className="mobile-menu-row w-full justify-between"
            data-current={mobileGroups[key].some(active) || undefined}
          >
            {t(key)}
            <Icon name="chevron-down" size={16} />
          </AccordionTrigger>
        </AccordionHeader>
        <AccordionPanel>
          {mobileGroups[key].map((item) => navLink(item, true))}
        </AccordionPanel>
      </AccordionItem>
    );
  }

  return (
    <Dialog
      open={open && pathname === openedPath}
      onOpenChange={(next) => {
        if (next) setOpenedPath(pathname);
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <IconButton
            icon={open ? 'x' : 'menu'}
            label={open ? common('close') : t('menu')}
            tooltipSide="bottom"
          />
        }
      />
      <DialogContent className="mobile-menu-dialog" initialFocus="content">
        <DialogTitle className="sr-only">{t('menu')}</DialogTitle>
        <div className="mobile-menu-topbar">
          <Link href="/" aria-label="1694.io" onClick={() => setOpen(false)}>
            <Logo size={24} />
          </Link>
          <DialogClose
            render={
              <IconButton
                icon="x"
                label={common('close')}
                tooltipSide="bottom"
              />
            }
          />
        </div>
        <div className="mobile-menu-scroll">
          {isConnected && <MobileMenuNotifications />}
          <nav aria-label={t('navigation')}>
            <Accordion
              multiple
              defaultValue={[initialGroup]}
              aria-label={t('navigation')}
            >
              {navLink('home')}
              {navLink('dreps')}
              {group('proposals')}
              {navLink('analytics')}
              {navLink('pulse')}
              {group('learn')}
            </Accordion>
            <div className="bg-surface-sunken mt-4 px-4 pb-2">
              <h3 className="type-caption text-text-secondary py-3">
                {t('more')}
              </h3>
              {navLink('mbos', false, true)}
              {navLink('entities', false, true)}
            </div>
          </nav>
          {isConnected && (
            <MobileMenuAccount onNavigate={() => setOpen(false)} />
          )}
          <div className="px-4 py-4">
            <div className="mobile-menu-choice">
              <span>{t('language')}</span>
              <SelectButton
                label={t('language')}
                value={locale}
                options={Object.entries(languageNames).map(
                  ([value, label]) => ({ value, label }),
                )}
                onValueChange={(value) => {
                  setOpen(false);
                  changeLanguage(value);
                }}
              />
            </div>
            <div className="mobile-menu-choice">
              <span>{t('theme')}</span>
              <SelectButton
                label={t('theme')}
                value={theme}
                options={(['light', 'dark', 'system'] as const).map(
                  (value) => ({ value, label: t(value) }),
                )}
                onValueChange={(value) => setTheme(value as ThemePreference)}
              />
            </div>
            {!isSaved && (
              <p role="status" className="type-caption py-2">
                {t('preferencesNotSaved')}{' '}
                <Button variant="text" onClick={retry}>
                  {t('retry')}
                </Button>
              </p>
            )}
            {!isConnected && (
              <div className="mt-4">
                <Button
                  fullWidth
                  pending={isConnecting}
                  pendingLabel={t('connecting')}
                  onClick={() => {
                    setOpen(false);
                    openModal(ModalType.LOGIN);
                  }}
                >
                  {t('connectWallet')}
                </Button>
              </div>
            )}
          </div>
          <div className="px-4 pb-6">
            <h3 className="type-body-small text-text-secondary">
              {t('elsewhere')}
            </h3>
            <div className="flex flex-wrap gap-x-5">
              {[
                [
                  'GovTool',
                  urls.govToolUrl ||
                    (CONFIGURED_NETWORK_ID === 1
                      ? mobileElsewhere.govToolMainnet
                      : mobileElsewhere.govToolPreview),
                ],
                ['Cardano', mobileElsewhere.cardano],
                ['Intersect', mobileElsewhere.intersect],
              ].map(([name, href]) => (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="type-body-small text-text-secondary ui-focus:outline-focus-ring ui-focus:outline-2 inline-flex min-h-11 items-center gap-1 underline underline-offset-4"
                >
                  {name}
                  <ExternalMark />
                </a>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
