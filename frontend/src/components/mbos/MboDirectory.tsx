'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useDebouncedCallback, useDebounce } from 'use-debounce';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { MboGroupCard } from './MboGroupCard';
import { useMboUrl } from '@/hooks/useMboUrl';
import { filterMboGroups, type MboGroup } from '@/lib/mboGroups';
import { mboKinds, mboRoles, mboSearchMaxLength } from '@/lib/mboRoutes';

const grid = 'gap-space-5 grid min-w-0 grid-cols-1 md:grid-cols-2';

export function MboDirectory({
  groups,
  loading = false,
}: {
  groups?: MboGroup[];
  loading?: boolean;
}) {
  const t = useTranslations('mboRoutes');
  const shell = useTranslations('shell');
  const directory = useTranslations('mboDirectory');
  const { state, write, dropped } = useMboUrl(false, !loading);
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const retryRequested = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!groups || !retryRequested.current) return;
    retryRequested.current = false;
    if (document.activeElement === document.body) searchInput.current?.focus();
  }, [groups]);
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
  const clear = (changes: Partial<typeof state> = {}) => {
    commitSearch.cancel();
    setSearch({ observed: state.q, draft: '' });
    write({ q: '', ...changes });
  };
  const reset = () => clear({ kind: undefined, role: undefined });
  const query = search.draft.trim().slice(0, mboSearchMaxLength).trim();
  const results =
    groups &&
    filterMboGroups(groups, {
      ...state,
      q: query,
    });
  const [settledCount] = useDebounce(results?.length, 350);
  const active = [
    query ? directory('searchFilter', { query }) : '',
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
        resultStatus: !loading ? (
          <div className="gap-space-3 flex min-w-0 flex-wrap items-center justify-between">
            <div className="gap-space-2 flex min-w-0 flex-col">
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                aria-label={directory('results')}
                className={results ? undefined : 'sr-only'}
              >
                {results
                  ? t('count', { count: settledCount ?? results.length })
                  : t(retrying ? 'loading' : 'failed')}
              </p>
              {results && (
                <p className="type-body-small text-text-secondary wrap-anywhere">
                  {active.length
                    ? directory('activeFilters', {
                        filters: active.join(' · '),
                      })
                    : directory('noFilters')}
                </p>
              )}
            </div>
            {results && results.length > 0 && (
              <Button variant="secondary" onClick={reset}>
                {t('reset')}
              </Button>
            )}
          </div>
        ) : null,
        toolbar: (
          <search
            aria-label={t('filters')}
            className="gap-space-4 flex min-w-0 flex-wrap items-end [&_button]:min-h-11 [&_button]:min-w-11 [&_input]:h-11"
          >
            <div className="min-w-0 grow basis-64">
              <SearchField
                ref={searchInput}
                disabled={loading}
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
                onClear={loading ? undefined : () => clear()}
              />
            </div>
            <SelectButton
              disabled={loading}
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
              disabled={loading}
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
        ),
      }}
    >
      <div className="gap-space-4 flex flex-col">
        {!loading && dropped.includes('kind') && (
          <Alert kind="info" title={t('kind')}>
            {t('unknownKind')}
          </Alert>
        )}
        {loading && (
          <LoadingPlaceholder label={t('loading')}>
            <div className={grid}>
              {[0, 1, 2, 3].map((card) => (
                <div
                  key={card}
                  className="rounded-large border-border-subtle bg-surface-raised gap-space-5 p-space-5 flex min-w-0 flex-col border motion-safe:animate-[pulse_2s_ease-in-out_2]"
                >
                  <div className="gap-space-4 flex items-center">
                    <Skeleton className="size-12 shrink-0 rounded-full" />
                    <Skeleton className="h-5 w-1/2" />
                  </div>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-10 w-1/2" />
                </div>
              ))}
            </div>
          </LoadingPlaceholder>
        )}
        {!loading && !results && (
          <StatePanel
            headingLevel={3}
            title={t('failed')}
            actions={[
              {
                variant: 'secondary',
                children: t(retrying ? 'loading' : 'retry'),
                'aria-disabled': retrying || undefined,
                onClick: () => {
                  if (retrying) return;
                  retryRequested.current = true;
                  startRetry(() => router.refresh());
                },
              },
            ]}
          >
            <p>{t('failedBody')}</p>
          </StatePanel>
        )}
        {results?.length === 0 && (
          <StatePanel
            headingLevel={3}
            title={t('empty')}
            actions={[
              {
                variant: 'secondary',
                children: t('reset'),
                onClick: () => {
                  searchInput.current?.focus();
                  reset();
                },
              },
            ]}
          >
            {query && <p>{t('emptyQuery', { query })}</p>}
            <p>{t('emptyBody')}</p>
          </StatePanel>
        )}
        {/* An empty list would be announced as "Results, 0 items" beside the empty state. */}
        {results && results.length > 0 && (
          <ul
            role="list"
            aria-label={directory('results')}
            data-mbo-grid
            data-content-reveal
            className={grid}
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
