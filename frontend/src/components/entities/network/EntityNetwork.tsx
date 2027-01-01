'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { raisedPanel } from '@/components/ui/classes';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { LoadingPlaceholder } from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { useScreenDimension } from '@/hooks/useScreenDimension';
import { networkShows, type EntityDirectoryState } from '@/lib/entityDirectory';
import type { NetworkView, NodeOf } from '@/lib/entityNetwork';
import {
  networkCurrencies,
  type FilteredNetwork,
} from '@/lib/entityNetworkView';
import type { NetworkPlaces, NetworkShape } from '@/lib/networkSizes';
import { placeNetwork } from '@/lib/placeNetwork';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { useEntityDate } from '../useEntityDate';
import { NetworkLegend } from './NetworkLegend';
import { NetworkList, NodeName } from './NetworkList';
import type { NetworkPicture } from './NetworkPicture';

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
  shown,
  currency,
}: {
  view: NetworkView;
  shape: NetworkShape;
  shown: FilteredNetwork;
  currency: string;
}) {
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
      <Picture
        key={shape}
        shown={shown}
        places={places}
        shape={shape}
        currency={currency}
      />
      <p className="type-body-small text-text-secondary">
        {t('network.moveHint')}
      </p>
    </div>
  );
}

const shownEntities = 10;

function Unlinked({ nodes }: { nodes: NodeOf<'entity'>[] }) {
  const t = useTranslations('entityDirectory.network');
  const [all, setAll] = useState(false);
  return (
    <section className={`${raisedPanel} gap-space-3 flex flex-col items-start`}>
      <h2 className="type-body-strong">
        {t('unlinkedTitle', { count: nodes.length })}
      </h2>
      <p className="type-body-small text-text-secondary">{t('unlinkedBody')}</p>
      <ul className="gap-x-space-4 gap-y-space-2 type-body-small flex min-w-0 flex-wrap wrap-anywhere">
        {(all ? nodes : nodes.slice(0, shownEntities)).map((node) => (
          <li key={node.id}>
            <NodeName node={node} />
          </li>
        ))}
      </ul>
      {nodes.length > shownEntities && (
        <Button variant="text" onClick={() => setAll(!all)}>
          {all ? t('showFewer') : t('showAll', { count: nodes.length })}
        </Button>
      )}
    </section>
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
  const preset = isMobile ? 'list' : 'picture';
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
      {show === 'picture' ? (
        <>
          <PictureArea
            view={view}
            shape={isMobile ? 'tall' : 'wide'}
            shown={shown}
            currency={currency}
          />
          <NetworkLegend currency={currency} />
          {shown.unlinked.length > 0 && <Unlinked nodes={shown.unlinked} />}
        </>
      ) : (
        <NetworkList
          shown={shown}
          currency={currency}
          searching={Boolean(state.q)}
        />
      )}
    </div>
  );
}
