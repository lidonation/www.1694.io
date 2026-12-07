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
import { Button as UiButton } from '@ui-sdk/react/button';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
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

const wide = '(min-width: 1024px)';
const desktop = () => window.matchMedia(wide).matches;
const serverDesktop = () => false;
function subscribeDesktop(notify: () => void) {
  const query = window.matchMedia(wide);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
const control = cx(
  'type-label rounded-small text-action-primary bg-surface-raised border-border-control enabled:hover:bg-surface-sunken min-h-11 cursor-pointer border px-2 py-1 disabled:cursor-default disabled:opacity-60',
  focusRing,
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
    <ul className="space-y-2">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            aria-current={current === section.id ? 'location' : undefined}
            onClick={(event) => onJump(event, section.id)}
            className={cx(
              'type-body-small rounded-small aria-[current=location]:bg-surface-sunken hover:bg-state-hover flex min-h-11 flex-col gap-1 px-2 py-1',
              focusRing,
            )}
          >
            <span className="text-action-primary underline underline-offset-2">
              {section.kind === 'removed' ? (
                t.rich('diffRemovedAt', {
                  name: locationName(section, t),
                  versionName: fromName,
                  location: (children) => <span lang="en">{children}</span>,
                  version: (children) => <span lang="en">{children}</span>,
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
      className="cip-source rounded-medium border-border-subtle bg-surface-raised space-y-4 border p-4"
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
                className="rounded-small bg-surface-sunken flex min-w-0 flex-col-reverse justify-end gap-1 p-3"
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
        <dl className="space-y-3">
          {[result.from, result.to].map((version) => (
            <div key={version.id}>
              <dt>
                <span lang="en">{version.name}</span> — {t('diffHash')}
              </dt>
              <dd>
                <code>{version.anchor?.hash ?? '—'}</code>
              </dd>
            </div>
          ))}
        </dl>
      </Alert>
    );
  if (!pair.from || !pair.to)
    return (
      <Alert kind="info" title={t('diffChooseTitle')}>
        {t('diffChoose')}
      </Alert>
    );
  return (
    <div className="space-y-3">
      <Alert kind="danger" title={t('diffUnavailableTitle')}>
        {result?.unavailable.length
          ? result.unavailable.map((side) => (
              <p key={side}>
                {t.rich('diffUnavailableBody', {
                  name: result[side].name,
                  version: (children) => <span lang="en">{children}</span>,
                })}
              </p>
            ))
          : t('diffError')}
      </Alert>
      <div className="flex flex-wrap gap-2">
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
    subscribeDesktop,
    desktop,
    serverDesktop,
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
    const motion = window.matchMedia(
      '(prefers-reduced-motion: no-preference)',
    ).matches;
    target.focus({ preventScroll: true });
    target.style.scrollMarginBlockStart = `${(toolbar.current?.offsetHeight ?? 0) + 88}px`;
    target.scrollIntoView({
      block: 'start',
      behavior: motion ? 'smooth' : 'instant',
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
        { label: translate('cipReader.learn') },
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
            <h2 id={railId} className="type-title-sm mb-3">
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
            className="comparison-toolbar rounded-medium border-border-subtle bg-surface-raised mb-6 grid items-center gap-2 border p-2"
          >
            <label className="type-label flex min-h-11 cursor-pointer items-center gap-2">
              <Switch
                checked={only}
                onCheckedChange={setOnly}
                className={cx(
                  'border-border-control bg-surface-sunken data-checked:bg-action-primary rounded-pill relative h-6 w-10 shrink-0 border',
                  focusRing,
                )}
              >
                <SwitchThumb className="bg-text-secondary data-checked:bg-action-on-primary rounded-pill absolute inset-s-0.5 top-0.5 size-4.5 data-checked:inset-s-auto data-checked:inset-e-0.5" />
              </Switch>
              {t('diffOnly')}
            </label>
            <div className="comparison-step grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
              <UiButton
                className={control}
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
                className={control}
                disabled={active >= total}
                aria-label={t('diffNext')}
                onClick={() => step(active + 1)}
              >
                <Icon name="chevron-right" size={16} />
                <span className="sr-only md:not-sr-only">{t('diffNext')}</span>
              </UiButton>
            </div>
            <div
              role="group"
              aria-label={t('diffView')}
              className="hidden gap-1 lg:flex"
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
                location: (children) => <span lang="en">{children}</span>,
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
