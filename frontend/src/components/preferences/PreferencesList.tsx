'use client';

import { useId, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useLocale, useTranslations } from 'next-intl';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { SearchField } from '@/components/ui/SearchField';
import { useSetting } from '@/hooks/useSettings';
import { expandPreferencesSetting } from '@/lib/settings/definitions';
import type {
  PreferenceRow,
  PreferencesDialogProps,
} from './preferences.types';
import { usePreferenceSections } from './usePreferenceSections';

export function PreferencesList({
  governanceActionsAvailable,
  alert,
}: PreferencesDialogProps & { alert?: ReactNode }) {
  const sections = usePreferenceSections(governanceActionsAvailable);
  const t = useTranslations('preferences');
  const locale = useLocale();
  const baseId = useId();
  const [query, setQuery] = useState('');
  // Rows stay listed after they return to their default, so nothing moves mid-choice.
  const [changedOnly, setChangedOnly] = useState<ReadonlySet<string> | null>(
    null,
  );
  const [allExpanded, setAllExpanded] = useSetting(expandPreferencesSetting);
  const [opened, setOpened] = useState<string[] | null>(null);

  const rows = sections.flatMap((section) => section.rows);
  const changed = rows.filter((row) => row.onDefault).map((row) => row.id);
  const words = query.trim().toLocaleLowerCase(locale);
  const shown = sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter(
        (row) =>
          (!changedOnly || changedOnly.has(row.id) || row.onDefault) &&
          [section.title, row.label, row.help, ...(row.keywords ?? [])]
            .join('\n')
            .toLocaleLowerCase(locale)
            .includes(words),
      ),
    }))
    .filter((section) => section.rows.length > 0);
  const shownIds = shown.flatMap((section) => section.rows.map(({ id }) => id));
  const open = opened ?? (allExpanded ? rows.map(({ id }) => id) : []);
  const everyShownOpen =
    shownIds.length > 0 && shownIds.every((id) => open.includes(id));

  function toggleAll() {
    setAllExpanded(!everyShownOpen);
    setOpened(everyShownOpen ? [] : rows.map(({ id }) => id));
  }

  return (
    <div className="pb-space-1">
      <div className="bg-surface-raised -mt-space-3 gap-space-3 pt-space-3 pb-space-3 sticky -top-3 z-10 flex flex-col">
        {alert}
        <div className="gap-space-3 flex flex-wrap items-center">
          <div className="min-w-0 grow basis-full md:basis-0">
            <SearchField
              label={t('search')}
              placeholder={t('search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery('')}
            />
          </div>
          <Button
            variant="secondary"
            aria-pressed={changedOnly !== null}
            onClick={() =>
              setChangedOnly(changedOnly ? null : new Set(changed))
            }
          >
            {changedOnly && <Icon name="check" size={16} />}
            {t('changed', { count: changed.length })}
          </Button>
          <Button
            variant="secondary"
            disabled={shownIds.length === 0}
            onClick={toggleAll}
          >
            {t(everyShownOpen ? 'collapseAll' : 'expandAll')}
          </Button>
        </div>
      </div>
      <p
        aria-live="polite"
        className={cx(
          'type-body text-text-secondary',
          shown.length === 0 && 'py-space-6',
        )}
      >
        {shown.length === 0 &&
          t(changedOnly && !words ? 'nothingChanged' : 'noMatch')}
      </p>
      {/* Keyboard focus must not stop underneath the sticky search. */}
      <Accordion
        multiple
        value={open}
        onValueChange={setOpened}
        className={
          alert
            ? '[&_:is(a,button,[role=switch])]:scroll-mt-80'
            : '[&_:is(a,button,[role=switch])]:scroll-mt-32'
        }
      >
        {shown.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`${baseId}-${section.id}`}
            className="pt-space-4"
          >
            <h3
              id={`${baseId}-${section.id}`}
              className="type-label text-text-secondary pb-space-2 md:px-space-3"
            >
              {section.title}
            </h3>
            {section.rows.map((row) => (
              <Row key={row.id} row={row} id={`${baseId}-${row.id}`} />
            ))}
          </section>
        ))}
      </Accordion>
    </div>
  );
}

function Row({ row, id }: { row: PreferenceRow; id: string }) {
  const t = useTranslations('preferences');
  const helpId = row.help ? `${id}-help` : undefined;
  return (
    <AccordionItem
      value={row.id}
      className="group border-border-subtle border-t"
    >
      <AccordionHeader render={<h4 />}>
        <AccordionTrigger
          id={`${id}-row`}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-describedby={helpId}
          className={cx(
            'ui-hover:bg-state-hover rounded-medium gap-x-space-3 py-space-2 md:gap-x-space-5 md:px-space-3 grid min-h-14 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center text-start md:grid-cols-[15rem_minmax(0,1fr)_auto_auto]',
            focusRing,
          )}
        >
          <span id={`${id}-label`} className="type-body-strong">
            {row.label}
          </span>
          <span
            id={helpId}
            className="type-body-small text-text-secondary hidden truncate group-data-open:whitespace-normal md:block"
          >
            {row.help}
          </span>
          <span
            id={`${id}-value`}
            className="type-label text-action-primary text-end"
          >
            {row.value}
          </span>
          <span className="text-text-secondary flex group-data-open:rotate-180">
            <Icon name="chevron-down" size={16} />
          </span>
        </AccordionTrigger>
      </AccordionHeader>
      <AccordionPanel className="gap-space-3 pt-space-1 pb-space-5 md:px-space-3 flex flex-col">
        {row.help && (
          <p className="type-body-small text-text-secondary md:hidden">
            {row.help}
          </p>
        )}
        <div className="gap-x-space-5 gap-y-space-3 flex flex-wrap items-center">
          {row.control(helpId)}
          {row.example && (
            <p className="type-body-small text-text-secondary">{row.example}</p>
          )}
          {row.onDefault && (
            <span className="-ms-space-5">
              <Button
                variant="text"
                onClick={() => {
                  // This button goes with the change it undoes; the row keeps the focus.
                  flushSync(() => row.onDefault?.());
                  document.getElementById(`${id}-row`)?.focus();
                }}
              >
                {t('backToDefault')}
              </Button>
            </span>
          )}
        </div>
      </AccordionPanel>
    </AccordionItem>
  );
}
