'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useDebouncedCallback } from 'use-debounce';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { StatePanel } from '@/components/ui/StatePanel';
import { focusRing, cx } from '@/components/ui/classes';
import { Link } from '@/navigation';
import { useMboUrl } from '@/hooks/useMboUrl';
import { filterMboGroups, type MboGroup } from '@/lib/mboGroups';
import {
  mboKinds,
  mboRoles,
  mboPath,
  mboSearchMaxLength,
} from '@/lib/mboRoutes';

export function MboDirectory({ groups }: { groups?: MboGroup[] }) {
  const t = useTranslations('mboRoutes');
  const shell = useTranslations('shell');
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
  return (
    <DirectoryFrame
      content={{
        title: shell('mbos'),
        home: shell('home'),
        lead: t('lead'),
        filters: t('filters'),
        results: t('results'),
        toolbar: groups ? (
          <div className="gap-space-4 flex min-w-0 flex-wrap items-end">
            <div className="min-w-0 grow basis-64">
              <SearchField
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
              label={t('kind')}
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
              label={t('role')}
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
      }}
    >
      <div className="gap-space-4 flex flex-col">
        {dropped.includes('kind') && (
          <Alert kind="info" title={t('kind')}>
            {t('unknownKind')}
          </Alert>
        )}
        {!results ? (
          <StatePanel headingLevel={2} title={t('failed')}>
            <p>{t('failedBody')}</p>
          </StatePanel>
        ) : (
          <>
            <p className="type-body-small text-text-secondary">
              {t('coverage')}
            </p>
            <p role="status" aria-label={t('results')}>
              {t('count', { count: results.length })}
            </p>
            {!results.length && (
              <StatePanel headingLevel={2} title={t('empty')}>
                <p>{t('emptyBody')}</p>
              </StatePanel>
            )}
            <ul className="gap-space-4 flex flex-col">
              {results.map((group) => (
                <li key={group.slug}>
                  <Link
                    lang="en"
                    translate="no"
                    className={cx(
                      'type-title-sm text-action-primary rounded-small underline underline-offset-4',
                      focusRing,
                    )}
                    href={mboPath(group.slug)}
                  >
                    {group.name}
                  </Link>
                  <p
                    lang="en"
                    translate="no"
                    className="type-body text-text-secondary"
                  >
                    {group.description}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </DirectoryFrame>
  );
}
