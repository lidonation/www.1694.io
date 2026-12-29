import { useId, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing } from '@/components/ui/classes';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';
import { useStickyAside } from '@/hooks/useStickyAside';
import type { ProfileNotesPage } from '@/services/requests/getProfileNotes';
import { noteReactionIcons, noteReactionKinds } from './NoteListCard';

const surface = 'border-border-subtle bg-surface-raised rounded-large border';
const width = (value: number, max: number) =>
  `${max ? Math.min(100, (value / max) * 100) : 0}%`;

function Bar({ ratio }: { ratio: string }) {
  return (
    <span
      aria-hidden="true"
      className="bg-surface-sunken rounded-pill block h-2 overflow-hidden"
    >
      <span
        className="bg-accent rounded-pill block h-full"
        style={{ width: ratio }}
      />
    </span>
  );
}

function NotesInNumbers({
  numbers,
  owner = false,
}: {
  numbers: ProfileNotesPage['numbers'];
  owner?: boolean;
}) {
  const heading = useId();
  const t = useTranslations('profileNotes');
  const format = useFormatter();
  const monthMax = Math.max(
    0,
    ...(numbers?.months.map(({ count }) => count) ?? []),
  );
  const reactionMax = Math.max(0, ...Object.values(numbers?.reactions ?? {}));
  return (
    <section
      aria-labelledby={heading}
      className={cx(surface, 'space-y-space-5 p-space-4')}
    >
      <div className="space-y-space-1">
        <h3 id={heading} className="type-title-sm">
          {t('numbers')}
        </h3>
        <p className="type-body-small text-text-secondary">
          {t(owner ? 'numbersOwnerSource' : 'numbersSource')}
        </p>
      </div>
      {!numbers ? (
        <p className="type-body-small text-text-secondary">
          {t('numbersError')}
        </p>
      ) : (
        <>
          <div className="space-y-space-3">
            <h4 className="type-label">{t('published')}</h4>
            <p className="type-title-md tabular-nums">
              {format.number(numbers.total)}
            </p>
            <ul className="type-caption text-text-secondary gap-space-1 grid list-none grid-cols-6 text-center tabular-nums">
              {numbers.months.map(({ count, month }) => (
                <li key={month} className="gap-space-1 flex min-w-0 flex-col">
                  <span>{format.number(count)}</span>
                  <span
                    aria-hidden="true"
                    className="bg-surface-sunken rounded-small mx-auto flex h-12 w-full max-w-6 items-end overflow-hidden"
                  >
                    <span
                      className="bg-accent rounded-t-small w-full"
                      style={{ height: width(count, monthMax) }}
                    />
                  </span>
                  <span className="wrap-anywhere">
                    {format.dateTime(new Date(`${month}-01T00:00:00Z`), {
                      month: 'short',
                      timeZone: 'UTC',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="border-border-subtle space-y-space-3 pt-space-4 border-t">
            <h4 className="type-label">{t('reactions')}</h4>
            <p className="type-title-md tabular-nums">
              {format.number(numbers.reactionCount)}
            </p>
            <ul className="type-caption space-y-space-2 list-none tabular-nums">
              {noteReactionKinds.map((kind) => (
                <li
                  key={kind}
                  className="gap-space-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center"
                >
                  <Icon name={noteReactionIcons[kind]} size={16} />
                  <span className="sr-only">{t(kind)}</span>
                  <Bar ratio={width(numbers.reactions[kind], reactionMax)} />
                  <span>{format.number(numbers.reactions[kind])}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="border-border-subtle space-y-space-3 pt-space-4 border-t">
            <h4 className="type-label">{t('responseFigure')}</h4>
            <p className="type-title-md tabular-nums">
              {format.number(numbers.responseCount)}
            </p>
            <div className="type-caption space-y-space-2 tabular-nums">
              <p className="gap-x-space-2 flex flex-wrap justify-between">
                <span>{t('hasResponse')}</span>
                <span>
                  {t('ofTotal', {
                    count: numbers.notesWithResponses,
                    total: numbers.total,
                  })}
                </span>
              </p>
              <Bar ratio={width(numbers.notesWithResponses, numbers.total)} />
              <p className="gap-x-space-2 flex flex-wrap justify-between">
                <span>{t('average')}</span>
                <span>
                  {format.number(numbers.averageResponses, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}
                </span>
              </p>
            </div>
          </div>
          {numbers.tags.length > 0 && (
            <div className="border-border-subtle space-y-space-3 pt-space-4 border-t">
              <h4 className="type-label">{t('topTags')}</h4>
              <ul className="type-caption space-y-space-2 list-none tabular-nums">
                {numbers.tags.map(({ tag, count }) => (
                  <li key={tag} className="gap-space-2 flex justify-between">
                    <span className="min-w-0 truncate" title={tag}>
                      {tag}
                    </span>
                    <span>{format.number(count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function AboutNotes() {
  const t = useTranslations('profileNotes');
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className={surface}>
      <h3 className="type-title-sm">
        <CollapsibleTrigger
          className={cx(
            'rounded-large gap-space-3 px-space-4 py-space-3 flex min-h-11 w-full items-center justify-between text-start',
            focusRing,
          )}
          onKeyDown={toggleOnActivationKey(setOpen)}
        >
          {t('about')}
          <span className={open ? 'rotate-180' : undefined}>
            <Icon name="chevron-down" size={20} />
          </span>
        </CollapsibleTrigger>
      </h3>
      <CollapsiblePanel className="border-border-subtle p-space-4 border-t">
        <dl className="type-body-small space-y-space-3">
          {(['writtenBy', 'onChain', 'sharing', 'language'] as const).map(
            (key) => (
              <div key={key}>
                <dt className="type-label">{t(key)}</dt>
                <dd className="text-text-secondary">{t(`${key}Value`)}</dd>
              </div>
            ),
          )}
        </dl>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function NotesSideColumn({
  numbers,
  owner = false,
}: {
  numbers: ProfileNotesPage['numbers'];
  owner?: boolean;
}) {
  const column = useStickyAside(true);
  return (
    <aside
      ref={column}
      className="gap-space-4 flex w-full max-w-[35rem] min-w-0 flex-col self-start lg:sticky lg:top-[var(--sticky-aside-top,24px)]"
    >
      <AboutNotes />
      <NotesInNumbers numbers={numbers} owner={owner} />
    </aside>
  );
}
