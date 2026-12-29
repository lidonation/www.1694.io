'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useTimeOfDayFormatter } from '@/components/formatting/Values';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { Switch } from '@/components/ui/Switch';
import { isLocale } from '@/constants/locales';
import { usePreferences } from '@/hooks/usePreferences';
import { languageNames, useShellLanguage } from '@/hooks/useShellLanguage';
import { createLocaleFormatters } from '@/i18n/formatters';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { externalConfig } from '@/lib/external/config';
import { browserDefaults } from '@/lib/preferences/store';
import { preferenceOptions, type Preferences } from '@/lib/preferences/types';
import { clearRecentVisits, useStoredVisits } from '@/lib/recentVisits';
import { adaValue, dateValue } from '@/lib/valueFormatters';
import { closePreferences, preferencesAction } from './dialogState';
import { PreferenceChips } from './PreferenceChips';
import type { PreferenceRow, PreferenceSection } from './preferences.types';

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

type Key = keyof Preferences;
type OnOffKey = 'reduceMotion' | 'aiPanel' | 'recentVisits' | 'adaHandles';
type RowText = Pick<PreferenceRow, 'label' | 'help' | 'example'>;

/** Every preference as a list row, grouped by what it changes. Client only. */
export function usePreferenceSections(
  governanceActionsAvailable = externalConfig.internalPageAvailable,
): PreferenceSection[] {
  const t = useTranslations('preferences');
  const notificationText = useTranslations('notificationMenu');
  const searchText = useTranslations('globalSearch');
  const locale = useLocale();
  const format = useMemo(
    () => createLocaleFormatters(isLocale(locale) ? locale : 'en'),
    [locale],
  );
  const changeLanguage = useShellLanguage();
  const store = usePreferences();
  const p = store.preferences;
  const visits = useStoredVisits();
  function change<K extends Key>(key: K, value: Preferences[K]) {
    store.setPreference(key, value);
    preferencesAction('saved');
  }
  function chooseLanguage(value: string) {
    changeLanguage(value);
    preferencesAction('saved');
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
  const defaults = browserDefaults();
  function row<K extends Key>(
    key: K,
    text: RowText,
    parts: Pick<PreferenceRow, 'value' | 'keywords' | 'control'>,
  ): PreferenceRow {
    return {
      id: key,
      ...text,
      ...parts,
      onDefault:
        p[key] === defaults[key] ? undefined : () => change(key, defaults[key]),
    };
  }
  function chips<K extends Key>(
    key: K,
    text: RowText,
    label: (value: Preferences[K]) => string,
  ) {
    const options = (
      preferenceOptions[key] as readonly unknown[] as readonly Preferences[K][]
    ).map((value) => ({ value, label: label(value) }));
    return row(key, text, {
      value: label(p[key]),
      keywords: options.map((option) => option.label),
      control: (descriptionId) => (
        <PreferenceChips
          label={text.label}
          descriptionId={descriptionId}
          options={options}
          value={p[key]}
          onChange={(value) => change(key, value)}
        />
      ),
    });
  }
  function toggle<K extends OnOffKey>(
    key: K,
    text: RowText,
    on: Preferences[K],
    off: Preferences[K],
  ) {
    const checked = p[key] === on;
    return row(key, text, {
      value: t(checked ? 'choices.on' : 'choices.off'),
      control: (descriptionId) => (
        <Switch
          label={text.label}
          descriptionId={descriptionId}
          checked={checked}
          onCheckedChange={(next) => change(key, next ? on : off)}
        />
      ),
    });
  }

  return [
    {
      id: 'appearance',
      title: t('sections.appearance'),
      rows: [
        chips('theme', { label: t('theme'), help: t('themeHelp') }, (value) =>
          t(`choices.${value}`),
        ),
        {
          ...row(
            'language',
            { label: t('language'), help: t('languageHelp') },
            {
              value: isLocale(locale) ? languageNames[locale] : undefined,
              keywords: Object.values(languageNames),
              control: () => (
                <SelectButton
                  label={t('language')}
                  value={locale}
                  options={preferenceOptions.language.map((value) => ({
                    value,
                    label: languageNames[value],
                  }))}
                  onValueChange={chooseLanguage}
                />
              ),
            },
          ),
          onDefault:
            p.language === defaults.language
              ? undefined
              : () => chooseLanguage(defaults.language),
        },
        chips(
          'textSize',
          { label: t('textSize'), help: t('textSizeHelp') },
          (value) => t(`choices.${value}`),
        ),
        toggle(
          'reduceMotion',
          { label: t('reduceMotion'), help: t('reduceMotionHelp') },
          'on',
          'off',
        ),
      ],
    },
    {
      id: 'amounts',
      title: t('sections.amounts'),
      rows: [
        chips(
          'adaAmounts',
          {
            label: t('adaAmounts'),
            example: t('example', {
              value: adaValue(2960000, locale, p.adaAmounts, 'list'),
            }),
          },
          (value) => t(`choices.${value}`),
        ),
        chips(
          'dates',
          {
            label: t('dates'),
            example: t('dateExample', {
              value: dateExample,
              epoch: format.number(594),
            }),
          },
          (value) => t(`choices.${value}`),
        ),
        chips(
          'timeOfDay',
          {
            label: t('timeOfDay'),
            example: t('example', { value: timeExample }),
          },
          (value) => t(`choices.${value}`),
        ),
        ...(adaHandlesEnabled()
          ? [
              toggle(
                'adaHandles',
                {
                  label: t('adaHandles'),
                  help: t('adaHandlesHelp'),
                  example: t.rich('adaHandlesExample', {
                    identity: () => (
                      <span className="gap-x-space-2 inline-flex flex-wrap items-center">
                        {store.hydrated && p.adaHandles === 'show' && (
                          <span className="rounded-pill bg-surface-sunken text-text-primary px-space-2">
                            $hopper
                          </span>
                        )}
                        <bdi>stake1u8k4…q2m7</bdi>
                      </span>
                    ),
                  }),
                },
                'show',
                'hide',
              ),
            ]
          : []),
      ],
    },
    {
      id: 'links',
      title: t('sections.links'),
      rows: [
        chips(
          'explorer',
          { label: t('explorer'), help: t('explorerHelp') },
          (value) => brands[value],
        ),
        chips(
          'governanceActionView',
          {
            label: t('governanceActionView'),
            help: governanceDescription,
            example: t('govToolHelp'),
          },
          (value) => brands[value],
        ),
      ],
    },
    {
      id: 'votingCenter',
      title: t('sections.votingCenter'),
      rows: [
        toggle(
          'aiPanel',
          { label: t('aiPanel'), help: t('aiPanelHelp') },
          'on',
          'off',
        ),
      ],
    },
    {
      id: 'notifications',
      title: t('sections.notifications'),
      rows: [
        {
          id: 'notifications',
          label: notificationText('preferences.title'),
          help: t('notificationsHelp'),
          control: () => (
            <Button
              variant="secondary"
              href="/notifications/settings"
              onClick={closePreferences}
            >
              {notificationText('settings')}
            </Button>
          ),
        },
      ],
    },
    {
      id: 'device',
      title: t('sections.device'),
      rows: [
        toggle(
          'recentVisits',
          { label: t('recentVisits'), help: t('recentVisitsHelp') },
          'on',
          'off',
        ),
        {
          id: 'clearVisits',
          label: searchText('recent'),
          help: t('clearVisitsHelp'),
          value: t('visitCount', { count: visits.length }),
          control: () => (
            <Button
              variant="secondary"
              disabled={visits.length === 0}
              focusableWhenDisabled
              onClick={clearRecentVisits}
            >
              {t('clearVisitsAction')}
            </Button>
          ),
        },
      ],
    },
  ];
}
