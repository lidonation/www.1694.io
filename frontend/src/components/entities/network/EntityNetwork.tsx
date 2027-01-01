'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { cx, focusRing, raisedPanel } from '@/components/ui/classes';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { LoadingPlaceholder } from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { useScreenDimension } from '@/hooks/useScreenDimension';
import {
  networkPreset,
  networkShows,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';
import type { NetworkNode, NetworkView } from '@/lib/entityNetwork';
import {
  networkCurrencies,
  nodeName,
  type FilteredNetwork,
} from '@/lib/entityNetworkView';
import type { NetworkPlaces, NetworkShape } from '@/lib/networkSizes';
import { placeNetwork } from '@/lib/placeNetwork';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { useEntityDate } from '../useEntityDate';
import { DetailsPanel } from './DetailsPanel';
import { FirstRows } from './FirstRows';
import { NetworkDetails } from './NetworkDetails';
import { NetworkLegend } from './NetworkLegend';
import { NetworkList } from './NetworkList';
import type { NetworkPicture } from './NetworkPicture';
import { NodeButton, type OpenNode } from './NodeButton';

type Drawing = {
  view: NetworkView;
  shape: NetworkShape;
  /** Absent when it could not be drawn. */
  ready?: {
    places: NetworkPlaces;
    Picture: ComponentType<Parameters<typeof NetworkPicture>[0]>;
  };
};

/** The drawing code and the places load here, so that the list never waits for them. */
function PictureArea({
  view,
  shape,
  ...picture
}: {
  view: NetworkView;
  shape: NetworkShape;
} & Omit<Parameters<typeof NetworkPicture>[0], 'places' | 'shape'>) {
  const t = useTranslations('entityDirectory');
  const [attempt, setAttempt] = useState(0);
  const [drawing, setDrawing] = useState<Drawing>();
  useEffect(() => {
    const stop = new AbortController();
    Promise.all([
      import('./NetworkPicture'),
      placeNetwork(view, shape, stop.signal),
    ]).then(
      ([{ NetworkPicture: Picture }, places]) => {
        if (!stop.signal.aborted)
          setDrawing({ view, shape, ready: { places, Picture } });
      },
      () => {
        if (!stop.signal.aborted) setDrawing({ view, shape });
      },
    );
    return () => stop.abort();
  }, [view, shape, attempt]);

  if (drawing?.view !== view || drawing.shape !== shape)
    return (
      <LoadingPlaceholder label={t('network.loading')}>
        <div
          className={`${raisedPanel} type-body text-text-secondary flex aspect-5/7 items-center justify-center md:aspect-5/3`}
        >
          {t('network.loading')}
        </div>
      </LoadingPlaceholder>
    );
  if (!drawing.ready)
    return (
      <div role="alert">
        <StatePanel
          headingLevel={2}
          title={t('network.pictureErrorTitle')}
          actions={[
            {
              children: t('retry'),
              onClick: () => {
                setDrawing(undefined);
                setAttempt(attempt + 1);
              },
            },
          ]}
        >
          {t('network.pictureErrorBody')}
        </StatePanel>
      </div>
    );
  const { Picture, places } = drawing.ready;
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      <Picture key={shape} {...picture} places={places} shape={shape} />
      <p className="type-body-small text-text-secondary">
        {t('network.selectHint')} {t('network.moveHint')}
      </p>
    </div>
  );
}

/** The entities that the picture leaves out, or what a search found. */
function Names({ nodes, onOpen }: { nodes: NetworkNode[]; onOpen: OpenNode }) {
  return (
    <FirstRows items={nodes}>
      {(shown) => (
        <ul className="gap-x-space-4 gap-y-space-2 flex min-w-0 flex-wrap">
          {shown.map((node) => (
            <li key={node.id}>
              <NodeButton node={node} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </FirstRows>
  );
}

export function EntityNetwork({
  view,
  shown,
  state,
  onChange,
}: {
  view: NetworkView;
  /** What the filters leave of it. */
  shown: FilteredNetwork;
  state: EntityDirectoryState;
  onChange: (changes: Partial<EntityDirectoryState>) => void;
}) {
  const t = useTranslations('entityDirectory.network');
  const table = useTranslations('entityDirectory.table');
  const format = useFormatter();
  const formatDate = useEntityDate();
  const sourceName = useSourceName();
  const { isMobile } = useScreenDimension();
  const preset = networkPreset(isMobile);
  const show = state.show ?? preset;
  const currency = state.currency ?? 'ADA';
  const currencies = networkCurrencies(view);
  const sources = (availability: 'unavailable' | 'incomplete') =>
    view.sources.filter((source) => source.availability === availability);
  const unread = sources('unavailable');
  const incomplete = sources('incomplete');
  const names = (from: typeof unread) =>
    format.list(from.map(({ source }) => sourceName(source)));
  const catalystReadAt = view.sources.find(
    ({ source }) => source === 'project-catalyst',
  )?.readAt;

  const selected = view.nodes.find(({ id }) => id === state.node);
  const [opened, setOpened] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element>(null);
  const results = useRef<HTMLDivElement>(null);
  const open: OpenNode = (node) => {
    const from = document.activeElement;
    if (!panel.current?.contains(from)) opener.current = from;
    setOpened(true);
    onChange({ node });
  };
  const close = () => {
    setOpened(false);
    onChange({ node: undefined });
  };
  // Details that an address opened have no opener, and a new search can remove it.
  const backTo = () =>
    opener.current instanceof HTMLElement && opener.current.isConnected
      ? opener.current
      : results.current;

  return (
    <div
      className="gap-space-4 flex min-w-0 flex-col"
      data-entity-network={show}
    >
      {unread.length > 0 && (
        <Alert
          kind="warning"
          title={table('unreadTitle', { sources: names(unread) })}
        >
          {t('unreadBody', {
            count: unread.length,
            entities: shown.unread.length,
          })}
        </Alert>
      )}
      {incomplete.length > 0 && (
        <Alert
          kind="warning"
          title={t('incompleteTitle', { sources: names(incomplete) })}
        >
          {t('incompleteBody')}
        </Alert>
      )}
      {catalystReadAt && (
        <p className="type-body-small text-text-secondary">
          {table('catalystRead', { date: formatDate(catalystReadAt) })}
        </p>
      )}
      <div className="gap-space-3 flex min-w-0 flex-col items-start justify-between sm:flex-row sm:items-center">
        {show === 'picture' ? (
          <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
            <span aria-hidden="true" className="type-label">
              {t('sizeBy')}
            </span>
            <SegmentedControl
              label={t('sizeBy')}
              options={currencies.map((value) => ({
                value,
                label: value === 'ADA' ? t('ada') : value,
              }))}
              value={currency}
              onValueChange={(value) =>
                onChange({ currency: value === 'ADA' ? undefined : value })
              }
            />
          </div>
        ) : (
          <p className="type-body-small text-text-secondary">{t('listLead')}</p>
        )}
        <SegmentedControl
          label={t('show')}
          options={networkShows.map((value) => ({ value, label: t(value) }))}
          value={show}
          onValueChange={(value) =>
            onChange({ show: value === preset ? undefined : value })
          }
        />
      </div>
      <div
        className={
          selected &&
          'gap-space-5 grid min-w-0 lg:grid-cols-[minmax(0,1fr)_22rem]'
        }
      >
        <div
          ref={results}
          tabIndex={-1}
          className={cx(
            'gap-space-4 rounded-large flex min-w-0 flex-col',
            focusRing,
          )}
        >
          {show === 'picture' ? (
            <>
              {shown.matches.length > 0 && (
                <div
                  role="group"
                  aria-labelledby="network-matches"
                  className="gap-space-2 flex min-w-0 flex-col items-start"
                >
                  <h2 id="network-matches" className="type-body-strong">
                    {t('matches', { count: shown.matches.length })}
                  </h2>
                  <Names nodes={shown.matches} onOpen={open} />
                </div>
              )}
              <PictureArea
                view={view}
                shape={isMobile ? 'tall' : 'wide'}
                shown={shown}
                currency={currency}
                selected={selected?.id}
                match={shown.matches[0]?.id}
                onOpen={open}
                onClose={close}
              />
              <NetworkLegend currency={currency} />
              {shown.unlinked.length > 0 && (
                <section
                  className={`${raisedPanel} gap-space-3 flex flex-col items-start`}
                >
                  <h2 className="type-body-strong">
                    {t('unlinkedTitle', { count: shown.unlinked.length })}
                  </h2>
                  <p className="type-body-small text-text-secondary">
                    {t('unlinkedBody')}
                  </p>
                  <Names nodes={shown.unlinked} onOpen={open} />
                </section>
              )}
            </>
          ) : (
            <NetworkList
              shown={shown}
              currency={currency}
              searching={Boolean(state.q)}
              onOpen={open}
            />
          )}
        </div>
        {selected && (
          <div ref={panel} className="contents">
            <DetailsPanel
              id={selected.id}
              title={
                selected.kind === 'funder' ? (
                  nodeName(selected, sourceName)
                ) : (
                  <span translate="no">{selected.name}</span>
                )
              }
              takesFocus={opened}
              opener={backTo}
              onClose={close}
            >
              <NetworkDetails
                key={selected.id}
                view={view}
                node={selected}
                onOpen={open}
              />
            </DetailsPanel>
          </div>
        )}
      </div>
    </div>
  );
}
