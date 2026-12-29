'use client';

import { useState } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { useRememberedView } from '@/hooks/useSettings';
import { voterNotesByStakeSetting } from '@/lib/settings/definitions';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { choice } from '@/services/requests/votingCenter';

const noteBase = {
  id: z.string().min(1),
  choice,
  credential: z.string().min(1),
  stakeLovelace: z.string().regex(/^\d+$/),
  timestampMs: z.number().int().nonnegative(),
};
// Parse notes at the source boundary (IPFS or browser unlock) before rendering.
export const browserNote = z.discriminatedUnion('visibility', [
  z.object({ ...noteBase, visibility: z.literal('public'), text: z.string() }),
  z.object({
    ...noteBase,
    visibility: z.literal('private'),
    text: z.string().nullable(),
  }),
]);
export type BrowserNote = z.infer<typeof browserNote>;

const pageSize = 10;
const choiceFilters = ['all', ...choice.options] as const;
type ChoiceFilter = (typeof choiceFilters)[number];

// Mount inside the wallet session boundary. Unmount on session or action changes.
export function SentimentNotes({ notes }: { notes: readonly BrowserNote[] }) {
  const t = useTranslations('votingCenter.sentiment.notes');
  const label = useTranslations('votingCenter.choice');
  const locale = useLocale();
  const format = useFormatter();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<ChoiceFilter>('all');
  const [byStake, setByStake] = useRememberedView(voterNotesByStakeSetting);
  const [limit, setLimit] = useState(pageSize);
  const search = query.trim().normalize('NFC').toLocaleLowerCase(locale);
  const matching = notes
    .filter(
      (note) =>
        (chosen === 'all' || note.choice === chosen) &&
        (!search ||
          note.text
            ?.normalize('NFC')
            .toLocaleLowerCase(locale)
            .includes(search)),
    )
    .sort((a, b) => {
      if (byStake) {
        const difference = BigInt(b.stakeLovelace) - BigInt(a.stakeLovelace);
        if (difference) return difference > BigInt(0) ? 1 : -1;
      }
      return b.timestampMs - a.timestampMs || a.id.localeCompare(b.id);
    });
  const publicCount = notes.filter(
    (note) => note.visibility === 'public',
  ).length;
  return (
    <section className="gap-space-3 flex min-w-0 flex-col">
      <h3 className="type-title-sm">{t('heading')}</h3>
      <p>
        {t('counts', {
          public: publicCount,
          private: notes.length - publicCount,
        })}
      </p>
      {notes.length > 0 && (
        <>
          <SearchField
            label={t('search')}
            placeholder={t('placeholder')}
            labelVisible
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(pageSize);
            }}
          />
          <div className="self-start">
            <SelectButton
              label={t('choice')}
              value={chosen}
              onValueChange={(value) => {
                setChosen(value as ChoiceFilter);
                setLimit(pageSize);
              }}
              options={choiceFilters.map((value) => ({
                value,
                label: value === 'all' ? t('allChoices') : label(value),
              }))}
            />
          </div>
          <p>{t('order', { order: byStake ? 'stake' : 'newest' })}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setByStake(!byStake);
              setLimit(pageSize);
            }}
          >
            {byStake ? t('byNewest') : t('byStake')}
          </Button>
          {!matching.length ? (
            <p>{t('noMatch')}</p>
          ) : (
            <ul className="gap-space-3 flex flex-col">
              {matching.slice(0, limit).map((note) => (
                <li
                  key={note.id}
                  className="border-border-subtle p-space-3 rounded-medium border wrap-anywhere"
                >
                  <p className="font-semibold">
                    {label(note.choice)} ·{' '}
                    {note.visibility === 'public' ? t('public') : t('private')}
                  </p>
                  <p className="type-caption text-text-secondary">
                    {note.credential} · <Money lovelace={note.stakeLovelace} />{' '}
                    ·{' '}
                    {format.dateTime(note.timestampMs, { dateStyle: 'medium' })}
                  </p>
                  <p className="whitespace-pre-wrap">
                    {note.text ?? t('locked')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {limit < matching.length && (
            <Button
              variant="secondary"
              onClick={() => setLimit(limit + pageSize)}
            >
              {t('more')}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
