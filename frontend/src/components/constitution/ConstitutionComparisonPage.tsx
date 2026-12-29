'use client';

import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { useSearchParams } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useRememberedAddressView } from '@/hooks/useSettings';
import { constitutionViewSetting } from '@/lib/settings/definitions';
import { Button as UiButton } from '@ui-sdk/react/button';
import { Toggle } from '@ui-sdk/react/toggle';
import { CipRetryButton } from '@/components/1694.io/CipRetryButton';
import { ReaderFrame } from '@/components/learn/ReaderFrame';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing } from '@/components/ui/classes';
import {
  constitutionView,
  type ConstitutionHistory,
} from '@/lib/constitutionHistory';
import { constitutionPath } from '@/lib/constitutionReader';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import type {
  ComparisonResult,
  ComparisonSection,
} from '@/services/requests/getConstitutionComparison';
import { englishText } from './englishText';
import { ComparisonPickers, type ComparisonPair } from './ComparisonPickers';
import {
  ComparisonBadges,
  ComparisonFold,
  ComparisonText,
  locationName,
  sectionKinds,
  sectionLabels,
} from './ComparisonText';
import { comparisonVersionOptions } from './VersionHistory';
import './constitution-comparison.css';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { screenQuery } from '@/lib/screenQuery';
import { Switch } from '@/components/ui/Switch';

const desktop = screenQuery('(min-width: 1024px)');
const serverDesktop = () => false;
const control = cx(
  'type-label rounded-small text-action-primary bg-surface-raised border-border-control enabled:hover:bg-surface-sunken min-h-11 cursor-pointer border px-space-2 py-space-1 disabled:cursor-default disabled:opacity-60',
  focusRing,
);

const stepControl = cx(
  control,
  'inline-flex items-center justify-center gap-space-1',
);

function ChangedSections({
  sections,
  fromName,
  current,
  onJump,
}: {
  sections: ComparisonSection[];
  fromName: string;
  current?: string;
  onJump: (event: MouseEvent<HTMLAnchorElement>, id: string) => void;
}) {
  const t = useConstitutionReaderTranslations();
  return (
    <ul className="space-y-space-2">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            aria-current={current === section.id ? 'location' : undefined}
            onClick={(event) => onJump(event, section.id)}
            className={cx(
              'type-body-small rounded-small aria-[current=location]:bg-surface-sunken hover:bg-state-hover gap-space-1 px-space-2 py-space-1 flex min-h-11 flex-col',
              focusRing,
            )}
          >
            <span className="text-action-primary underline underline-offset-2">
              {section.kind === 'removed' ? (
                t.rich('diffRemovedAt', {
                  name: locationName(section, t),
                  versionName: fromName,
                  location: englishText,
                  version: englishText,
                })
              ) : (
                <span lang="en">{locationName(section, t)}</span>
              )}
            </span>
            <ComparisonBadges section={section} />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Summary({
  result,
  mobileRail,
}: {
  result: ComparisonResult;
  mobileRail?: React.ReactNode;
}) {
  const t = useConstitutionReaderTranslations();
  const format = useFormatter();
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="cip-source rounded-medium border-border-subtle bg-surface-raised space-y-space-4 p-space-4 border"
    >
      <h2 id={id} className="type-title-sm">
        <span lang="en">{result.from.name}</span> →{' '}
        <span lang="en">{result.to.name}</span>
      </h2>
      {result.state === 'compared' ? (
        <>
          <p className="type-label text-text-secondary">{t('sectionsLabel')}</p>
          <dl className="comparison-figures">
            {sectionKinds.map((kind) => (
              <div
                key={kind}
                className="rounded-small bg-surface-sunken gap-space-1 p-space-3 flex min-w-0 flex-col-reverse justify-end"
              >
                <dt className="type-body-small">
                  {t(
                    kind === 'moved' ? 'diffMovedFigure' : sectionLabels[kind],
                  )}
                </dt>
                <dd className="type-title-lg tabular-nums">
                  {format.number(result.counts[kind])}
                </dd>
              </div>
            ))}
          </dl>
          <p className="type-caption text-text-secondary">
            {t('compareCaption')}
          </p>
          {mobileRail}
        </>
      ) : null}
    </section>
  );
}

function ComparisonState({
  result,
  pair,
}: {
  result?: ComparisonResult;
  pair: ComparisonPair;
}) {
  const t = useConstitutionReaderTranslations();
  if (result?.state === 'same_version')
    return (
      <Alert kind="info" title={t('diffSameTitle')}>
        {t('diffSameBody')}
      </Alert>
    );
  if (result?.state === 'no_differences')
    return (
      <Alert kind="info" title={t('diffNoneTitle')}>
        {[result.from, result.to].map((version) => (
          <span key={version.id} className="mt-space-2 block">
            <span lang="en">{version.name}</span> — {t('diffHash')}
            <code lang="en" className="block">
              {version.anchor?.hash ?? '—'}
            </code>
          </span>
        ))}
      </Alert>
    );
  if (!pair.from || !pair.to)
    return (
      <Alert kind="info" title={t('diffChooseTitle')}>
        {t('diffChoose')}
      </Alert>
    );
  return (
    <div className="space-y-space-3">
      <Alert kind="danger" title={t('diffUnavailableTitle')}>
        {result?.unavailable.length
          ? result.unavailable.map((side) => (
              <span key={side} className="block">
                {t.rich('diffUnavailableBody', {
                  name: result[side].name,
                  version: englishText,
                })}
              </span>
            ))
          : t('diffError')}
      </Alert>
      <div className="gap-space-2 flex flex-wrap">
        <CipRetryButton label={t('retry')} />
        {result?.unavailable.map((side) => {
          const original = actionAnchorLink(result[side].anchor?.url ?? null);
          return (
            original && (
              <Button
                key={side}
                variant="secondary"
                href={original.href}
                external
                aria-label={`${t('diffOriginal')}: ${result[side].name}`}
              >
                {t('diffOriginal')}
              </Button>
            )
          );
        })}
      </div>
    </div>
  );
}

export function ConstitutionComparisonPage({
  history,
  pair,
  result,
}: {
  history?: ConstitutionHistory;
  pair: ComparisonPair;
  result?: ComparisonResult;
}) {
  const locale = useLocale();
  const translate = useTranslations();
  const t = useConstitutionReaderTranslations();
  const search = useSearchParams();
  const isDesktop = useSyncExternalStore(
    desktop.subscribe,
    desktop.matches,
    serverDesktop,
  );
  const rememberView = useRememberedAddressView(
    'view',
    constitutionViewSetting,
  );
  const side = isDesktop && search.get('view') === 'side';
  const pairKey = JSON.stringify(pair);
  const [controls, setControls] = useState({ pairKey, active: 0, only: true });
  if (controls.pairKey !== pairKey)
    setControls({ pairKey, active: 0, only: true });
  const { active, only } = controls;
  const setActive = (active: number) => setControls({ ...controls, active });
  const setOnly = (only: boolean) => setControls({ ...controls, only });
  const toolbar = useRef<HTMLDivElement>(null);
  const railId = useId();
  const options = history
    ? comparisonVersionOptions(history, constitutionView(history, null), t)
    : [];
  const compared = result?.state === 'compared';
  const changed = compared
    ? result.sections.filter(({ kind }) => kind !== 'same')
    : [];
  const current =
    active > 0
      ? changed.find(
          ({ changeNumber, blocks }) =>
            changeNumber === active ||
            blocks.some(({ runs }) =>
              runs.some((run) => run.changeNumber === active),
            ),
        )
      : undefined;
  const total = result?.changeCount ?? 0;
  const position = (current: number) => t('diffPosition', { current, total });
  const focus = (target: HTMLElement) => {
    liquidScrollTo(target, {
      focus: true,
      clearance: (toolbar.current?.offsetHeight ?? 0) + 88,
    });
  };
  const step = (next: number) => {
    const target = document.getElementById(`constitution-change-${next}`);
    if (!target) return;
    setActive(next);
    focus(target);
  };
  const jump = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    window.history.pushState(null, '', `#${id}`);
    setActive(0);
    focus(target);
  };
  const setSide = (enabled: boolean) => {
    rememberView(enabled ? 'side' : 'inline');
    const url = new URL(window.location.href);
    if (enabled) url.searchParams.set('view', 'side');
    else url.searchParams.delete('view');
    window.history.pushState(null, '', url);
  };
  const railLabel = t('changedSections', { count: changed.length });
  const rail = compared ? (
    <ChangedSections
      sections={changed}
      fromName={result.from.name}
      current={current?.id}
      onJump={jump}
    />
  ) : null;
  return (
    <ReaderFrame
      className="constitution-comparison"
      title={t('compareTitle')}
      lead={t('compareLead')}
      breadcrumbs={[
        { label: translate('shell.home'), href: '/' },
        { label: translate('shell.learn') },
        { label: translate('shell.constitution'), href: constitutionPath },
        { label: t('compareCrumb') },
      ]}
      header={<ComparisonPickers options={options} pair={pair} />}
      source={
        compared || result?.state === 'no_differences' ? (
          <Summary
            result={result}
            mobileRail={
              compared && (
                <div className="lg:hidden">
                  <ComparisonFold key={pairKey} label={railLabel}>
                    {rail}
                  </ComparisonFold>
                </div>
              )
            }
          />
        ) : null
      }
      contents={
        compared ? (
          <nav
            className="cip-contents hidden lg:block"
            aria-labelledby={railId}
          >
            <h2 id={railId} className="type-title-sm mb-space-3">
              {railLabel}
            </h2>
            {rail}
          </nav>
        ) : null
      }
    >
      {compared ? (
        <>
          {(result.from.textCheck === 'mismatch' ||
            result.to.textCheck === 'mismatch') && (
            <Alert kind="warning" title={t('diffMismatchTitle')}>
              {t('diffMismatch')}
            </Alert>
          )}
          <div
            ref={toolbar}
            className="comparison-toolbar rounded-medium border-border-subtle bg-surface-raised mb-space-5 gap-space-2 p-space-2 grid items-center border"
          >
            <label className="type-label gap-space-2 flex min-h-11 cursor-pointer items-center">
              <Switch checked={only} onCheckedChange={setOnly} />
              {t('diffOnly')}
            </label>
            <div className="comparison-step gap-space-1 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center">
              <UiButton
                className={stepControl}
                disabled={active <= 1}
                aria-label={t('diffPrevious')}
                onClick={() => step(active - 1)}
              >
                <Icon name="chevron-left" size={16} />
                <span className="sr-only md:not-sr-only">
                  {t('diffPrevious')}
                </span>
              </UiButton>
              <span className="type-body-small text-center tabular-nums">
                {active ? position(active) : t('diffTotal', { total })}
              </span>
              <UiButton
                className={stepControl}
                disabled={active >= total}
                aria-label={t('diffNext')}
                onClick={() => step(active + 1)}
              >
                <span className="sr-only md:not-sr-only">{t('diffNext')}</span>
                <Icon name="chevron-right" size={16} />
              </UiButton>
            </div>
            <div
              role="group"
              aria-label={t('diffView')}
              className="gap-space-1 hidden lg:flex"
            >
              <Toggle
                pressed={!side}
                onPressedChange={() => {
                  if (side) setSide(false);
                }}
                className={cx(
                  control,
                  'data-pressed:bg-surface-sunken data-pressed:border-action-primary',
                )}
              >
                {t('diffSingle')}
              </Toggle>
              <Toggle
                pressed={side}
                onPressedChange={() => {
                  if (!side) setSide(true);
                }}
                className={cx(
                  control,
                  'data-pressed:bg-surface-sunken data-pressed:border-action-primary',
                )}
              >
                {t('diffSide')}
              </Toggle>
            </div>
          </div>
          <div role="status" className="sr-only">
            {current &&
              t.rich('diffAnnounce', {
                current: active,
                total,
                section: locationName(current, t),
                location: englishText,
              })}
          </div>
          <ComparisonText
            key={pairKey}
            sections={result.sections}
            only={only}
            side={side}
            active={active}
            lang={locale}
          />
        </>
      ) : (
        <ComparisonState result={result} pair={pair} />
      )}
    </ReaderFrame>
  );
}
