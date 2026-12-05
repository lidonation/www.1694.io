'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useDebouncedCallback, useDebounce } from 'use-debounce';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { StatePanel } from '@/components/ui/StatePanel';
import { MboGroupCard } from './MboGroupCard';
import { useMboUrl } from '@/hooks/useMboUrl';
import { filterMboGroups, type MboGroup } from '@/lib/mboGroups';
import { mboKinds, mboRoles, mboSearchMaxLength } from '@/lib/mboRoutes';

export function MboDirectory({ groups }: { groups?: MboGroup[] }) {
  const t = useTranslations('mboRoutes');
  const shell = useTranslations('shell');
  const directory = useTranslations('mboDirectory');
  const { state, write, dropped } = useMboUrl();
  const [search, setSearch] = useState({ observed: state.q, draft: state.q });
  // Filtering is local, so results follow the draft at once. The address (and
  // with it the server render and catalogue read) follows after a pause.
  const commitSearch = useDebouncedCallback((q: string) => write({ q }), 300);
  useEffect(() => () => commitSearch.cancel(), [commitSearch]);
  if (search.observed !== state.q) {
    const external = search.draft.trim() !== state.q;
    // History moved the query; a pending write would overwrite it.
    if (external) commitSearch.cancel();
    setSearch({
      observed: state.q,
      draft: external ? state.q : search.draft,
    });
  }
  const changeSearch = (q: string) => {
    setSearch({ observed: state.q, draft: q });
    commitSearch(q);
  };
  // One write: a second write in the same handler would not see the first.
  const choose = (changes: Partial<typeof state>) => {
    commitSearch.cancel();
    write({ q: search.draft, ...changes }, 'push');
  };
  const results =
    groups &&
    filterMboGroups(groups, {
      ...state,
      q: search.draft.trim().slice(0, mboSearchMaxLength).trim(),
    });
  const [settledCount] = useDebounce(results?.length, 350);
  const active = [
    search.draft.trim()
      ? directory('searchFilter', { query: search.draft.trim() })
      : '',
    state.kind ? `${t('kind')}: ${t(`kinds.${state.kind}`)}` : '',
    state.role ? `${t('role')}: ${t(`roles.${state.role}`)}` : '',
  ].filter(Boolean);
  return (
    <DirectoryFrame
      content={{
        title: shell('mbos'),
        home: shell('home'),
        lead: directory('lead'),
        filters: t('filters'),
        results: directory('results'),
        resultsHeadingVisible: true,
        introduction: groups ? (
          <>
            <p className="type-body-small text-text-secondary">
              {t('count', { count: groups.length })}
            </p>
            <p className="type-body-small text-text-secondary">
              {t('coverage')}
            </p>
          </>
        ) : null,
        resultStatus: groups ? (
          <div className="gap-space-3 flex min-w-0 flex-wrap items-center justify-between">
            <div className="gap-space-2 flex min-w-0 flex-col">
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                aria-label={directory('results')}
              >
                {t('count', { count: settledCount ?? groups.length })}
              </p>
              <p className="type-body-small text-text-secondary wrap-anywhere">
                {active.length
                  ? directory('activeFilters', { filters: active.join(' · ') })
                  : directory('noFilters')}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                commitSearch.cancel();
                setSearch({ observed: state.q, draft: '' });
                write({ q: '', kind: undefined, role: undefined });
              }}
            >
              {t('reset')}
            </Button>
          </div>
        ) : null,
        toolbar: groups ? (
          <search
            aria-label={t('filters')}
            className="gap-space-4 flex min-w-0 flex-wrap items-end [&_button]:min-h-11 [&_button]:min-w-11 [&_input]:h-11"
          >
            <div className="min-w-0 grow basis-64">
              <SearchField
                name="q"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                label={t('search')}
                placeholder={t('search')}
                labelVisible
                value={search.draft}
                maxLength={mboSearchMaxLength}
                onValueChange={changeSearch}
                onClear={() => {
                  commitSearch.cancel();
                  setSearch({ observed: state.q, draft: '' });
                  write({ q: '' });
                }}
              />
            </div>
            <SelectButton
              name="kind"
              label={t('kind')}
              showLabel
              value={state.kind ?? 'all'}
              options={[
                { value: 'all', label: t('allKinds') },
                ...mboKinds.map((value) => ({
                  value,
                  label: t(`kinds.${value}`),
                })),
              ]}
              onValueChange={(kind) =>
                choose({
                  kind:
                    kind === 'all' ? undefined : (kind as typeof state.kind),
                })
              }
            />
            <SelectButton
              name="role"
              label={t('role')}
              showLabel
              value={state.role ?? 'all'}
              options={[
                { value: 'all', label: t('allRoles') },
                ...mboRoles.map((value) => ({
                  value,
                  label: t(`roles.${value}`),
                })),
              ]}
              onValueChange={(role) =>
                choose({
                  role:
                    role === 'all' ? undefined : (role as typeof state.role),
                })
              }
            />
          </search>
        ) : null,
      }}
    >
      <div className="gap-space-4 flex flex-col">
        {dropped.includes('kind') && (
          <Alert kind="info" title={t('kind')}>
            {t('unknownKind')}
          </Alert>
        )}
        {!results && (
          <StatePanel headingLevel={2} title={t('failed')}>
            <p>{t('failedBody')}</p>
          </StatePanel>
        )}
        {results?.length === 0 && (
          <StatePanel headingLevel={2} title={t('empty')}>
            <p>{t('emptyBody')}</p>
          </StatePanel>
        )}
        {/* An empty list would be announced as "Results, 0 items" beside the empty state. */}
        {results && results.length > 0 && (
          <ul
            role="list"
            aria-label={directory('results')}
            data-mbo-grid
            className="gap-space-5 grid min-w-0 grid-cols-1 md:grid-cols-2"
          >
            {results.map((group) => (
              <li key={group.slug} className="min-w-0">
                <MboGroupCard group={group} groups={groups ?? []} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </DirectoryFrame>
  );
}
