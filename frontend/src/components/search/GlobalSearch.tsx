'use client';
import './global-search.css';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';

import {
  Command,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@ui-sdk/react/command';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type CSSProperties } from 'react';
import { useRouter } from '@/navigation';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { cx, focusRing } from '@/components/ui/classes';
import { useGlideOnReflow } from '@/hooks/useGlideOnReflow';
import type { GroupState } from '@/lib/globalSearch';
import {
  GLOBAL_SEARCH_MIN,
  GLOBAL_SEARCH_PER_GROUP,
  findPages,
  groupsWithoutResults,
  isGroupShown,
  loadingGroups,
  searchModels,
} from '@/lib/globalSearchModels';
import {
  clearRecentVisits,
  useRecentVisits,
  type VisitKind,
} from '@/lib/recentVisits';

const DEBOUNCE_MS = 250;

const groupOrder: GroupState['kind'][] = [
  ...searchModels.map(({ kind }) => kind),
  'page',
];

const loadSearch = () => import('@/lib/globalSearch');

function initials(name: string) {
  const words = name.split(/\s+/u).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return ends
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase();
}

/** A result's picture, or its initials when it has none or it fails to load. */
function HitAvatar({ title, src }: { title: string; src?: string }) {
  const [failed, setFailed] = useState<string>();
  const show = src && failed !== src;
  return (
    <span
      aria-hidden="true"
      data-testid="global-search-avatar"
      className={cx(
        'type-caption-strong bg-surface-sunken text-text-secondary border-border-subtle inline-flex size-8 shrink-0 items-center justify-center overflow-hidden border',
        'rounded-medium',
      )}
    >
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- Proxied DRep media and entity logos are not on the image optimizer's allow-list.
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(src)}
          className="size-full object-contain"
        />
      ) : (
        initials(title)
      )}
    </span>
  );
}
const MORE = 'more:';
const CLEAR = 'clear-recent';

const itemClass =
  'flex cursor-pointer items-center gap-space-3 rounded-medium px-space-3 py-space-2 text-text-primary data-highlighted:bg-surface-raised';

/** Placeholder rows, as tall (min-h-14) as the results they stand for. */
function LoadingHits({ rows = GLOBAL_SEARCH_PER_GROUP }: { rows?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="gap-space-3 px-space-3 py-space-2 flex min-h-14 items-center"
        >
          <Skeleton className="size-8 shrink-0" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

const labelClass =
  'type-label text-text-secondary px-space-3 pt-space-4 pb-space-2';

function useGlobalResults(query: string) {
  const [result, setResult] = useState<{ query: string; groups: GroupState[] }>(
    {
      query: '',
      groups: [],
    },
  );
  const q = query.trim();
  useEffect(() => {
    if (q.length < GLOBAL_SEARCH_MIN) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      // A letter typed and deleted leads back to results that are still up.
      setResult((current) =>
        current.query === q
          ? current
          : { query: q, groups: loadingGroups(q, current.groups) },
      );
      const onGroup = (group: GroupState) => {
        // Its placeholders are already up.
        if (group.status === 'loading') return;
        setResult((current) => {
          const next = current.groups.filter(
            (item) => item.kind !== group.kind,
          );
          next.push(group);
          return {
            query: q,
            groups: next.toSorted(
              (a, b) => groupOrder.indexOf(a.kind) - groupOrder.indexOf(b.kind),
            ),
          };
        });
      };
      loadSearch().then(
        ({ runGlobalSearch }) => {
          if (!controller.signal.aborted)
            void runGlobalSearch(q, controller.signal, onGroup);
        },
        () => {
          if (!controller.signal.aborted)
            setResult({ query: q, groups: groupsWithoutResults(q, 'error') });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);
  if (q.length < GLOBAL_SEARCH_MIN) return [];
  // Placeholders take the old results' place at once, so nothing blinks out
  // while the pause in typing is awaited.
  return result.query === q ? result.groups : loadingGroups(q, result.groups);
}

/**
 * The site-wide search: a trigger opens a full-page overlay that searches
 * every model with a record page at once, with recent visits before typing.
 * `field` is the wide homepage trigger; `header` is the header icon button.
 */
export function GlobalSearch({
  placeholder,
  className,
  variant = 'field',
}: {
  placeholder?: string;
  className?: string;
  variant?: 'field' | 'header';
}) {
  const t = useTranslations('globalSearch');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const recent = useRecentVisits();
  const groups = useGlobalResults(query);
  const searching = query.trim().length >= GLOBAL_SEARCH_MIN;
  const loading = groups.some((group) => group.status === 'loading');
  const pages: GroupState = {
    kind: 'page',
    status: 'ok',
    hits: searching ? findPages(query, t) : [],
  };
  const shown = [...groups, pages].filter(isGroupShown);
  const list = useGlideOnReflow<HTMLDivElement>();
  const allDone = groups.length === searchModels.length && !loading;
  const kindLabel = (kind: VisitKind | 'page') => t(`kinds.${kind}`);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void loadSearch().catch(() => {});
      }}
    >
      {variant === 'header' ? (
        <DialogTrigger
          aria-label={t('title')}
          className={className}
          data-testid="header-search-button"
          render={
            <IconButton icon="search" label={t('title')} tooltipSide="bottom" />
          }
        />
      ) : (
        <DialogTrigger
          className={cx(
            'border-border-strong bg-surface-raised text-text-secondary rounded-pill gap-space-3 py-space-1 ps-space-3 pe-space-4 flex min-h-12 w-full min-w-0 cursor-text items-center border text-start',
            focusRing,
            className,
          )}
          data-testid="global-search-trigger"
        >
          <Icon name="search" size={20} />
          {/* Long localized placeholders wrap at 375px instead of clipping. */}
          <span className="type-body line-clamp-2 min-w-0 wrap-anywhere">
            {query || placeholder || t('placeholder')}
          </span>
        </DialogTrigger>
      )}
      <DialogBackdrop className="bg-surface-page/80 fixed inset-0 z-50 backdrop-blur-sm" />
      <DialogContent
        className="bg-surface-page fixed inset-0 z-50 flex flex-col overflow-hidden outline-none"
        data-testid="global-search-overlay"
      >
        <DialogTitle className="sr-only">{t('title')}</DialogTitle>
        <Command
          filter={false}
          query={query}
          onQueryChange={(next) => setQuery(next)}
          status={
            searching && loading && shown.length === 0 ? 'loading' : 'idle'
          }
          onAction={(value) => {
            if (value === CLEAR) {
              clearRecentVisits();
              return;
            }
            go(value.startsWith(MORE) ? value.slice(MORE.length) : value);
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="border-border-subtle border-b">
            <div className="px-space-4 py-space-3 gap-space-3 mx-auto flex w-full max-w-[760px] items-center">
              <span className="text-text-secondary flex">
                <Icon name="search" size={20} />
              </span>
              <CommandInput
                aria-label={t('title')}
                placeholder={placeholder || t('placeholder')}
                className="type-body-large text-text-primary placeholder:text-text-secondary h-12 min-w-0 flex-1 bg-transparent outline-none"
                data-testid="global-search-input"
              />
              <DialogClose
                aria-label={t('close')}
                className={cx(
                  'text-text-secondary hover:bg-surface-sunken rounded-pill flex size-10 shrink-0 items-center justify-center',
                  focusRing,
                )}
              >
                <Icon name="x" size={20} />
              </DialogClose>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
            <div
              ref={list}
              className="px-space-4 pb-space-8 mx-auto w-full max-w-[760px]"
            >
              {searching ? (
                <>
                  {allDone &&
                  [...groups, pages].every(
                    (group) => group.status === 'ok' && group.hits.length === 0,
                  ) ? (
                    <p
                      role="status"
                      className="type-body text-text-secondary py-space-8 text-center"
                    >
                      {t('noResults', { query: query.trim() })}
                    </p>
                  ) : null}
                  {loading && shown.length === 0 ? (
                    <p
                      role="status"
                      className="type-body text-text-secondary py-space-8 text-center"
                    >
                      {t('searching')}
                    </p>
                  ) : null}
                </>
              ) : recent.length === 0 ? (
                <p className="type-body text-text-secondary py-space-8 text-center">
                  {t('hint')}
                </p>
              ) : null}
              <CommandList>
                {searching ? (
                  shown.map((group, index) => (
                    <div
                      key={group.kind}
                      data-glide={group.kind}
                      data-search-side={
                        groupOrder.indexOf(group.kind) % 2 ? 'right' : 'left'
                      }
                    >
                      {index > 0 ? (
                        <CommandSeparator className="border-border-subtle my-space-2 border-t" />
                      ) : null}
                      <CommandGroup
                        data-testid={`global-search-group-${group.kind}`}
                      >
                        <CommandGroupLabel className={labelClass}>
                          {kindLabel(group.kind)}
                          {group.status !== 'error' && group.scope ? (
                            <span className="ms-space-2 font-normal">
                              {group.scope}
                            </span>
                          ) : null}
                          {group.status === 'ok' &&
                          typeof group.total === 'number' ? (
                            <span className="ms-space-2 font-normal">
                              {group.total}
                            </span>
                          ) : null}
                        </CommandGroupLabel>
                        {group.status === 'loading' ? (
                          <>
                            <p className="sr-only">{t('searching')}</p>
                            <LoadingHits rows={group.rows} />
                          </>
                        ) : null}
                        {group.status === 'error' ? (
                          <p className="type-body-small text-text-secondary px-space-3 py-space-2">
                            {t('groupError')}
                          </p>
                        ) : null}
                        {group.status === 'ok'
                          ? group.hits.map((hit, row) => (
                              <CommandItem
                                key={hit.href}
                                value={hit.href}
                                label={hit.title}
                                className={cx(itemClass, 'min-h-14')}
                                data-search-hit=""
                                style={{ '--search-row': row } as CSSProperties}
                              >
                                {group.kind === 'drep' ? (
                                  <DRepAvatar
                                    decorative
                                    size="sm"
                                    drepId={hit.pictureOf}
                                    contentUrl={
                                      hit.pictureOf
                                        ? undefined
                                        : (hit.image ?? null)
                                    }
                                    name={hit.title}
                                  />
                                ) : hit.image !== undefined ||
                                  group.kind === 'entity' ? (
                                  <HitAvatar
                                    title={hit.title}
                                    src={hit.image}
                                  />
                                ) : null}
                                <span className="flex min-w-0 flex-1 flex-col">
                                  <span className="type-body truncate">
                                    {hit.title}
                                  </span>
                                  {hit.detail ? (
                                    <span className="type-caption text-text-secondary truncate">
                                      {hit.detail}
                                    </span>
                                  ) : null}
                                </span>
                              </CommandItem>
                            ))
                          : null}
                        {group.moreHref ? (
                          <CommandItem
                            value={`${MORE}${group.moreHref}`}
                            label={t('more', { kind: kindLabel(group.kind) })}
                            className={cx(itemClass, 'text-text-link min-h-11')}
                            data-testid={`global-search-more-${group.kind}`}
                          >
                            <span className="type-body-small flex-1">
                              {t('more', { kind: kindLabel(group.kind) })}
                            </span>
                            <Icon name="arrow-right" size={16} />
                          </CommandItem>
                        ) : null}
                      </CommandGroup>
                    </div>
                  ))
                ) : recent.length > 0 ? (
                  <CommandGroup data-testid="global-search-recent">
                    <CommandGroupLabel className={labelClass}>
                      {t('recent')}
                    </CommandGroupLabel>
                    {recent.map((visit) => (
                      <CommandItem
                        key={visit.href}
                        value={visit.href}
                        label={visit.title}
                        className={cx(itemClass, 'min-h-11')}
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="type-body truncate">
                            {visit.title}
                          </span>
                          <span className="type-caption text-text-secondary">
                            {kindLabel(visit.kind)}
                          </span>
                        </span>
                      </CommandItem>
                    ))}
                    <CommandItem
                      value={CLEAR}
                      label={t('clearRecent')}
                      className={cx(
                        itemClass,
                        'type-body-small text-text-secondary min-h-11',
                      )}
                    >
                      {t('clearRecent')}
                    </CommandItem>
                  </CommandGroup>
                ) : null}
              </CommandList>
            </div>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
