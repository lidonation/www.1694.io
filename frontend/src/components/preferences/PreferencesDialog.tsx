'use client';
import { useTimeOfDayFormatter } from '@/components/formatting/Values';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import Image from 'next/image';
import { usePreferences } from '@/hooks/usePreferences';
import { languageNames, useShellLanguage } from '@/hooks/useShellLanguage';
import { usePathname, useRouter } from '@/navigation';
import { preferenceOptions, type Preferences } from '@/lib/preferences/types';
import { getPreferencesSnapshot } from '@/lib/preferences/store';
import { externalConfig } from '@/lib/external/config';
import { externalUrl } from '@/lib/external/urls';
import { isLocale } from '@/constants/locales';
import { statusClasses } from '@/components/ui/statusClasses';
import { adaValue, dateValue } from '@/lib/valueFormatters';
import { createLocaleFormatters } from '@/i18n/formatters';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { PreferenceChips } from './PreferenceChips';
import {
  closePreferences,
  preferencesAction,
  preferencesFinalFocus,
  usePreferencesDialog,
} from './dialogState';
import type { PreferencesDialogProps } from './preferences.types';

const brands = {
  cardanoscan: externalConfig.explorers.cardanoscan.name,
  cexplorer: externalConfig.explorers.cexplorer.name,
  adastat: externalConfig.explorers.adastat.name,
  '1694': '1694.io',
  govtool: 'GovTool',
} satisfies Record<
  Preferences['explorer'] | Preferences['governanceActionView'],
  string
>;
const exampleDate = new Date('2026-07-08T14:02:00Z');
const relativeExampleNow = new Date('2026-07-11T14:02:00Z');

export function PreferencesDialog({
  governanceActionsAvailable = externalConfig.internalPageAvailable,
}: PreferencesDialogProps) {
  const t = useTranslations('preferences');
  const locale = useLocale();
  const format = useMemo(
    () => createLocaleFormatters(isLocale(locale) ? locale : 'en'),
    [locale],
  );
  const pathname = usePathname();
  const router = useRouter();
  const changeLanguage = useShellLanguage();
  const state = usePreferencesDialog();
  const store = usePreferences();
  const p = store.preferences;
  function change<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    store.setPreference(key, value);
    preferencesAction('saved');
  }
  function navigateLanguage(language: Preferences['language']) {
    if (language !== locale)
      router.replace(
        `${pathname}${window.location.search}${window.location.hash}`,
        { locale: language },
      );
  }
  function reset() {
    const previous = { ...p };
    store.reset();
    preferencesAction('reset', previous, isLocale(locale) ? locale : null);
    navigateLanguage(getPreferencesSnapshot().preferences.language);
  }
  function undo() {
    if (!state.undo) return;
    const previous = state.undo;
    store.updatePreferences(previous);
    preferencesAction('saved', null, null);
    navigateLanguage(state.undoLocale ?? previous.language);
  }
  const governanceDescription = governanceActionsAvailable
    ? t(`governanceAvailable.${p.governanceActionView}`)
    : t('governanceUnavailable');
  const dateExample = dateValue(
    exampleDate,
    locale,
    p.dates,
    relativeExampleNow.getTime(),
  );
  const formatTime = useTimeOfDayFormatter();
  const timeExample = formatTime(exampleDate);
  return (
    <Modal
      size="preferences"
      open={state.open}
      onOpenChange={(open) => {
        if (!open) closePreferences();
      }}
      title={t('title')}
      finalFocus={preferencesFinalFocus}
      focusTitle
      actions={
        <>
          <Button onClick={closePreferences}>{t('done')}</Button>
          <Button variant="text" onClick={reset}>
            {t('reset')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 pb-1">
        <p className="type-body-small text-text-secondary">{t('privacy')}</p>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={
            state.announcement ? 'type-caption text-text-secondary' : 'sr-only'
          }
        >
          {store.status !== 'not saved' && state.announcement && (
            <span key={state.revision}>
              {t(state.announcement === 'reset' ? 'resetSaved' : 'saved')}
            </span>
          )}
        </div>
        {store.status === 'not saved' && (
          <div
            role="alert"
            className={`${statusClasses.warning} rounded-medium border p-3`}
          >
            <p className="type-body-strong">{t('couldNotSave')}</p>
            <p className="type-body-small">{t('storageReason')}</p>
            <Button
              variant="text"
              onClick={() => {
                store.retry();
                preferencesAction(
                  getPreferencesSnapshot().status === 'reset'
                    ? 'reset'
                    : 'saved',
                );
              }}
            >
              {t('retry')}
            </Button>
          </div>
        )}
        {state.undo && (
          <div>
            <Button variant="text" onClick={undo}>
              {t('undo')}
            </Button>
          </div>
        )}
        <PreferenceChips
          label={t('explorer')}
          description={t('explorerHelp')}
          options={preferenceOptions.explorer.map((value) => ({
            value,
            label: brands[value],
          }))}
          value={p.explorer}
          onChange={(value) => change('explorer', value)}
        />
        <PreferenceChips
          label={t('governanceActionView')}
          description={governanceDescription}
          options={preferenceOptions.governanceActionView.map((value) => ({
            value,
            label: brands[value],
          }))}
          value={p.governanceActionView}
          onChange={(value) => change('governanceActionView', value)}
        />
        <div className="border-border-subtle rounded-medium border p-3">
          <p className="type-caption text-text-secondary mb-2">
            {t('govToolHelp')}
          </p>
          <div
            aria-hidden="true"
            className="type-body-strong mb-3 flex items-center gap-2"
          >
            <Image
              src="/govtool/AppLogo.svg"
              width={32}
              height={29}
              alt=""
              className="[[data-theme=dark]_&]:invert"
            />
            GovTool
          </div>
          <Button href={externalUrl('govtoolHome')} external>
            {t('openGovTool')}
          </Button>
        </div>
        <PreferenceChips
          label={t('theme')}
          description={t('themeHelp')}
          options={preferenceOptions.theme.map((value) => ({
            value,
            label: t(`choices.${value}`),
          }))}
          value={p.theme}
          onChange={(value) => change('theme', value)}
        />
        <div className="flex flex-col items-start gap-2">
          <p className="type-label">{t('language')}</p>
          <p className="type-caption text-text-secondary">
            {t('languageHelp')}
          </p>
          <SelectButton
            label={t('language')}
            value={locale}
            options={preferenceOptions.language.map((value) => ({
              value,
              label: languageNames[value],
            }))}
            onValueChange={(value) => {
              changeLanguage(value);
              preferencesAction('saved');
            }}
          />
        </div>
        <PreferenceChips
          label={t('adaAmounts')}
          options={preferenceOptions.adaAmounts.map((value) => ({
            value,
            label: t(`choices.${value}`),
          }))}
          value={p.adaAmounts}
          onChange={(value) => change('adaAmounts', value)}
          example={t('example', {
            value: adaValue(2960000, locale, p.adaAmounts, 'list'),
          })}
        />
        <PreferenceChips
          label={t('dates')}
          options={preferenceOptions.dates.map((value) => ({
            value,
            label: t(`choices.${value}`),
          }))}
          value={p.dates}
          onChange={(value) => change('dates', value)}
          example={t('dateExample', {
            value: dateExample,
            epoch: format.number(594),
          })}
        />
        <PreferenceChips
          label={t('timeOfDay')}
          options={preferenceOptions.timeOfDay.map((value) => ({
            value,
            label: t(`choices.${value}`),
          }))}
          value={p.timeOfDay}
          onChange={(value) => change('timeOfDay', value)}
          example={t('example', { value: timeExample })}
        />
        {adaHandlesEnabled() && (
          <PreferenceChips
            label={t('adaHandles')}
            description={t('adaHandlesHelp')}
            options={preferenceOptions.adaHandles.map((value) => ({
              value,
              label: t(`choices.${value}`),
            }))}
            value={p.adaHandles}
            onChange={(value) => change('adaHandles', value)}
            example={t.rich('adaHandlesExample', {
              identity: () => (
                <span className="inline-flex flex-wrap items-center gap-x-2">
                  {store.hydrated && p.adaHandles === 'show' && (
                    <span className="rounded-pill bg-surface-sunken text-text-primary px-2">
                      $hopper
                    </span>
                  )}
                  <bdi>stake1u8k4…q2m7</bdi>
                </span>
              ),
            })}
          />
        )}
      </div>
    </Modal>
  );
}
