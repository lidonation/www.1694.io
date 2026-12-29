'use client';
import { externalUrl } from '@/lib/external/urls';

import { PreferencesEntry } from '@/components/preferences/PreferencesEntry';
import { useEffect, useState } from 'react';
import { Button as UiButton } from '@ui-sdk/react/button';
import { useLocale, useTranslations } from 'next-intl';
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from '@ui-sdk/react/drawer';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { Link, usePathname } from '@/navigation';

import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { ExternalMark } from '@/components/ui/ExternalMark';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useShellLanguage, languageNames } from '@/hooks/useShellLanguage';
import { usePreferences } from '@/hooks/usePreferences';
import { useTheme } from '@/hooks/useTheme';
import {
  currentExploreDestination,
  exploreDestinations,
  exploreGroups,
  exploreIcons,
  exploreLabels,
  exploreOwnPages,
  type ExploreDestination,
} from '@/components/layout/explore';
import { mobileElsewhere } from '@/components/layout/mobile-menu.types';
import {
  MobileMenuAccount,
  MobileMenuNotifications,
} from '@/components/layout/MobileMenuAccount';

// The drawer's spring runs in script, so the site's Reduce motion CSS cannot
// shorten it. It already honours the system setting.
const instant = { response: 0.01, dampingRatio: 1 };

const groups = [...exploreGroups, exploreOwnPages];

export function SliderMenu() {
  const t = useTranslations('shell');
  const label = useTranslations();
  const common = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const changeLanguage = useShellLanguage();
  const { isSaved, retry } = useTheme();
  const { preferences } = usePreferences();
  const {
    wallet: { isConnected, isConnecting },
  } = useWallet();
  const { openModal } = useModals();
  const [open, setOpen] = useState(false);
  const [openedPath, setOpenedPath] = useState(pathname);
  const current = currentExploreDestination(pathname);
  const holdsCurrent = (items: readonly ExploreDestination[]) =>
    current !== undefined && items.includes(current);
  const initialGroup =
    groups.find(({ items }) => holdsCurrent(items))?.key ?? groups[0].key;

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

  function navLink(key: ExploreDestination, nested = false) {
    return (
      <UiButton
        key={key}
        render={<Link href={exploreDestinations[key]} />}
        onClick={() => setOpen(false)}
        aria-current={current === key ? 'page' : undefined}
        className={`mobile-menu-row ${nested ? 'mobile-menu-child' : ''}`}
      >
        <span className="explore-link-icon">
          <Icon name={exploreIcons[key]} size={20} />
        </span>
        {label(exploreLabels[key])}
      </UiButton>
    );
  }

  return (
    <Drawer
      side="end"
      physics={preferences.reduceMotion === 'on' ? instant : undefined}
      open={open && pathname === openedPath}
      onOpenChange={(next) => {
        if (next) setOpenedPath(pathname);
        setOpen(next);
      }}
    >
      <DrawerTrigger
        data-mobile-menu-trigger
        render={
          <IconButton
            icon={open ? 'x' : 'menu'}
            label={open ? common('close') : t('menu')}
            tooltipSide="bottom"
          />
        }
      />
      <DrawerBackdrop className="mobile-menu-backdrop" />
      <DrawerContent className="mobile-menu-sheet" initialFocus="content">
        <DrawerTitle className="sr-only">{t('menu')}</DrawerTitle>
        <div className="mobile-menu-topbar">
          <Link href="/" aria-label="1694.io" onClick={() => setOpen(false)}>
            <Logo size={24} />
          </Link>
          <DrawerClose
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
            {navLink('pulse')}
            <Accordion
              defaultValue={[initialGroup]}
              aria-label={t('navigation')}
            >
              {groups.map(({ key, label: heading, items }) => (
                <AccordionItem key={key} value={key}>
                  <AccordionHeader>
                    <AccordionTrigger
                      className="mobile-menu-row mobile-menu-group"
                      data-current={holdsCurrent(items) || undefined}
                    >
                      {label(heading)}
                      <Icon name="chevron-down" size={20} />
                    </AccordionTrigger>
                  </AccordionHeader>
                  <AccordionPanel className="mobile-menu-panel">
                    {items.map((item) => navLink(item, true))}
                  </AccordionPanel>
                </AccordionItem>
              ))}
            </Accordion>
          </nav>
          {isConnected && (
            <MobileMenuAccount onNavigate={() => setOpen(false)} />
          )}
          <div className="px-space-4 py-space-4">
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
            <PreferencesEntry mobile />
            {!isSaved && (
              <p role="status" className="type-caption py-space-2">
                {t('preferencesNotSaved')}{' '}
                <Button variant="text" onClick={retry}>
                  {t('retry')}
                </Button>
              </p>
            )}
          </div>
          <div className="px-space-4 pb-space-5">
            <h3 className="type-body-small text-text-secondary">
              {t('elsewhere')}
            </h3>
            <div className="gap-x-space-5 flex flex-wrap">
              {[
                ['GovTool', externalUrl('govtoolHome')],
                ['Cardano', mobileElsewhere.cardano],
                ['Intersect', mobileElsewhere.intersect],
              ].map(([name, href]) => (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="type-body-small text-text-secondary ui-focus:outline-focus-ring ui-focus:outline-2 gap-space-1 inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  {name}
                  <ExternalMark />
                </a>
              ))}
            </div>
          </div>
        </div>
        {!isConnected && (
          <div className="mobile-menu-footer">
            <Button
              fullWidth
              pending={isConnecting}
              pendingLabel={t('connecting')}
              onClick={() => {
                setOpen(false);
                openModal(ModalType.LOGIN, { roleFirst: true });
              }}
            >
              {t('connectWallet')}
            </Button>
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
