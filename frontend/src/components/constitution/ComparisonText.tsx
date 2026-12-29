'use client';

import { useLocale } from 'next-intl';
import { useState, type ReactNode } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Badge } from '@/components/ui/Badge';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';
import { cx, focusRing } from '@/components/ui/classes';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import type {
  ComparisonBlock,
  ComparisonLocation,
  ComparisonRun,
  ComparisonSection,
} from '@/services/requests/getConstitutionComparison';
import { englishText } from './englishText';

type Translate = ReturnType<typeof useConstitutionReaderTranslations>;

export const sectionKinds = ['changed', 'added', 'removed', 'moved'] as const;
export const sectionLabels = {
  changed: 'diffChanged',
  added: 'diffAdded',
  removed: 'diffRemoved',
  moved: 'diffMoved',
} as const;
const badgeKinds = {
  changed: 'warning',
  added: 'success',
  removed: 'danger',
  moved: 'info',
} as const;

export function locationName(location: ComparisonLocation, t: Translate) {
  return location.heading
    ? t('diffLocation', {
        heading: location.heading,
        part: location.part.label,
      })
    : location.part.label;
}

export function ComparisonBadges({ section }: { section: ComparisonSection }) {
  const t = useConstitutionReaderTranslations();
  return (
    <span className="gap-space-2 flex flex-wrap">
      {sectionKinds
        .filter(
          (kind) =>
            section.kind === kind || (kind === 'moved' && section.moved),
        )
        .map((kind) => (
          <Badge key={kind} kind={badgeKinds[kind]}>
            {t(sectionLabels[kind])}
          </Badge>
        ))}
    </span>
  );
}

const disclosure = cx(
  'type-label text-action-primary cursor-pointer text-start underline underline-offset-2 min-h-11',
  focusRing,
);

export function ComparisonFold({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const t = useConstitutionReaderTranslations();
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-medium bg-surface-sunken px-space-3 min-w-0"
    >
      <CollapsibleTrigger
        className={disclosure}
        onKeyDown={toggleOnActivationKey(setOpen)}
      >
        {label} · {t(open ? 'diffHide' : 'diffShow')}
      </CollapsibleTrigger>
      <CollapsiblePanel className="space-y-space-4 pb-space-3">
        {children}
      </CollapsiblePanel>
    </Collapsible>
  );
}

function MarkedRun({
  run,
  target,
  active,
}: {
  run: ComparisonRun;
  target?: boolean;
  active: number;
}) {
  const t = useConstitutionReaderTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  if (run.kind === 'equal') return run.text;
  const words = [...run.text.matchAll(/\S+/g)];
  const long = words.length > 90;
  const cutoff = long ? words[59].index + words[59][0].length : run.text.length;
  const Tag = run.kind === 'added' ? 'ins' : 'del';
  const cue = t(run.kind === 'added' ? 'diffAddedCue' : 'diffRemovedCue');
  const highlight = active === run.changeNumber;
  const mark = (text: string) => (
    <Tag className="comparison-mark">
      <span className="sr-only" lang={locale}>
        {cue}
      </span>
      {text}
    </Tag>
  );
  return (
    <span
      id={target ? `constitution-change-${run.changeNumber}` : undefined}
      tabIndex={target ? -1 : undefined}
      className="comparison-target"
      data-current={highlight || undefined}
    >
      {mark(run.text.slice(0, cutoff))}
      {long && (
        <Collapsible open={open} onOpenChange={setOpen} render={<span />}>
          <CollapsiblePanel render={<span />}>
            {mark(run.text.slice(cutoff))}
          </CollapsiblePanel>{' '}
          <CollapsibleTrigger
            lang={locale}
            className={disclosure}
            onKeyDown={toggleOnActivationKey(setOpen)}
          >
            {open ? t('diffLess') : t('diffRest', { count: words.length - 60 })}
          </CollapsibleTrigger>
        </Collapsible>
      )}
    </span>
  );
}

function groupRuns<T>(
  items: T[],
  isFoldable: (item: T) => boolean,
  minimum: number,
) {
  const groups: { start: number; items: T[]; fold: boolean }[] = [];
  for (let index = 0; index < items.length;) {
    let end = index + 1;
    if (isFoldable(items[index]))
      while (end < items.length && isFoldable(items[end])) end++;
    if (end - index < minimum) end = index + 1;
    groups.push({
      start: index,
      items: items.slice(index, end),
      fold: end - index >= minimum && isFoldable(items[index]),
    });
    index = end;
  }
  return groups;
}

function Block({
  block,
  side,
  targets,
  active,
}: {
  block: ComparisonBlock;
  side: boolean;
  targets: Set<ComparisonRun>;
  active: number;
}) {
  const t = useConstitutionReaderTranslations();
  const locale = useLocale();
  const leg = (column?: 'before' | 'after') => {
    const source = column ? block[column] : (block.after ?? block.before);
    if (!source)
      return (
        <div
          aria-hidden="true"
          className="rounded-small bg-surface-sunken min-h-8"
        />
      );
    const runs = block.runs.map((run, index) => {
      if (
        (column === 'before' && run.kind === 'added') ||
        (column === 'after' && run.kind === 'removed')
      )
        return null;
      return (
        <MarkedRun
          key={index}
          run={run}
          active={active}
          target={targets.has(run)}
        />
      );
    });
    const Tag = source.type === 'heading' ? 'h4' : 'p';
    return (
      <Tag
        className={source.type === 'heading' ? 'type-body-strong' : undefined}
      >
        {column ? (
          <span className="sr-only" lang={locale}>
            {t(column === 'before' ? 'diffBefore' : 'diffAfter')}:{' '}
          </span>
        ) : null}
        {source.type === 'item' ? `${source.marker} ` : null}
        {runs}
      </Tag>
    );
  };
  return side ? (
    <div className="gap-space-4 grid grid-cols-2">
      {leg('before')}
      {leg('after')}
    </div>
  ) : (
    leg()
  );
}

function Section({
  section,
  only,
  side,
  active,
  lang,
}: {
  section: ComparisonSection;
  only: boolean;
  side: boolean;
  active: number;
  lang: string;
}) {
  const t = useConstitutionReaderTranslations();
  const targets = new Set<ComparisonRun>();
  const seen = new Set<number>();
  for (const { runs } of section.blocks) {
    for (const run of runs) {
      const n = run.changeNumber;
      if (!n || seen.has(n) || section.changeNumber === n) continue;
      targets.add(run);
      seen.add(n);
    }
  }
  const groups = groupRuns(
    section.blocks,
    (block) =>
      only &&
      block.before?.type === 'paragraph' &&
      block.after?.type === 'paragraph' &&
      block.runs.every(({ kind }) => kind === 'equal'),
    2,
  );
  const title = section.heading ?? section.part.title ?? section.part.label;
  const richLocation = (
    key: 'diffWas' | 'diffWording',
    location: ComparisonLocation,
  ) =>
    t.rich(key, {
      name: locationName(location, t),
      location: englishText,
    });
  return (
    <section
      lang="en"
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      tabIndex={-1}
      className="comparison-target border-border-subtle space-y-space-3 pt-space-5 min-w-0 border-t"
    >
      <div
        id={
          section.changeNumber
            ? `constitution-change-${section.changeNumber}`
            : undefined
        }
        tabIndex={section.changeNumber ? -1 : undefined}
        data-current={section.changeNumber === active || undefined}
        className="comparison-target space-y-space-2"
      >
        <p className="type-caption text-text-secondary">{section.part.label}</p>
        <h3 id={`${section.id}-title`} className="type-title-sm">
          {title}
        </h3>
        <div lang={lang}>
          <ComparisonBadges section={section} />
          {section.was ? (
            <p className="text-text-secondary type-body-small mt-space-2">
              {richLocation('diffWas', section.was)}
            </p>
          ) : null}
          {section.wordingNowIn ? (
            <p className="text-text-secondary type-body-small mt-space-2">
              {richLocation('diffWording', section.wordingNowIn)}
            </p>
          ) : null}
        </div>
      </div>
      {groups.map(({ start, items, fold }) => {
        const body = items.map((block, index) => (
          <Block
            key={start + index}
            block={block}
            side={side}
            targets={targets}
            active={active}
          />
        ));
        return fold ? (
          <div key={start} lang={lang}>
            <ComparisonFold
              label={t('diffFoldParagraphs', { count: items.length })}
            >
              <div lang="en" className="space-y-space-3">
                {body}
              </div>
            </ComparisonFold>
          </div>
        ) : (
          <div key={start}>{body}</div>
        );
      })}
    </section>
  );
}

export function ComparisonText({
  sections,
  only,
  side,
  active,
  lang,
}: {
  sections: ComparisonSection[];
  only: boolean;
  side: boolean;
  active: number;
  lang: string;
}) {
  const t = useConstitutionReaderTranslations();
  return (
    <div className="comparison-text space-y-space-5">
      {side && (
        <div
          aria-hidden="true"
          className="type-label text-text-secondary gap-space-4 grid grid-cols-2"
        >
          <span>{t('diffBefore')}</span>
          <span>{t('diffAfter')}</span>
        </div>
      )}
      {groupRuns(sections, ({ kind }) => only && kind === 'same', 1).map(
        ({ items, fold }) => {
          const body = items.map((section) => (
            <Section
              key={section.id}
              section={section}
              only={only}
              side={side}
              active={active}
              lang={lang}
            />
          ));
          return fold ? (
            <ComparisonFold
              key={items[0].id}
              label={t('diffFoldSections', { count: items.length })}
            >
              {body}
            </ComparisonFold>
          ) : (
            body
          );
        },
      )}
    </div>
  );
}
