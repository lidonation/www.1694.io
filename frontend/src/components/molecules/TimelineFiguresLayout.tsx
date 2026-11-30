'use client';
import { useState, type ReactNode } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Button } from '@/components/ui/Button';
import { AdaAmount, DateValue } from '@/components/formatting/Values';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { focusRing } from '@/components/ui/classes';
import { useGetDRepTimelineFiguresQuery } from '@/hooks/useGetDRepTimelineFiguresQuery';
import type { DRepTimelinePage } from '../../../types/drep-timeline';
import type { TimelineFiguresResponse } from '../../../../backend/src/common/drep-timeline.contract';

export interface FiguresPanelState {
  data?: TimelineFiguresResponse;
  pending: boolean;
  error: boolean;
  retry: () => void;
}
export function TimelineFiguresPanel({
  data,
  pending,
  error,
  retry,
}: FiguresPanelState) {
  const votes = data?.summary.votes;
  const changes = data?.summary.delegationChanges;
  const positive =
    changes?.netLovelace !== null &&
    changes?.netLovelace !== undefined &&
    BigInt(changes.netLovelace) > BigInt(0);
  return (
    <section
      aria-label="Activity in numbers"
      className="rounded-medium border-border-subtle bg-surface-raised text-text-primary border p-4"
    >
      <h3 className="type-heading-sm">Activity in numbers</h3>
      <div
        className="min-h-[30rem] pt-3"
        aria-live="polite"
        aria-busy={pending || undefined}
      >
        {pending && <p className="text-text-secondary">Loading figures…</p>}
        {!pending && error && (
          <div className="space-y-3">
            <p>The figures could not be loaded.</p>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        {!pending && !error && data && (
          <div className="space-y-4 text-sm">
            <p className="text-text-secondary">
              From this DRep&apos;s on-chain record. Notes are not counted.
            </p>
            {votes && (
              <>
                <section aria-label="Votes cast">
                  <h4 className="font-semibold">Votes cast · {votes.total}</h4>
                  <p>
                    Yes {votes.yes} · No {votes.no} · Abstain {votes.abstain}
                  </p>
                </section>
                <section aria-label="Votes by epoch">
                  <h4 className="font-semibold">Votes by epoch</h4>
                  <ol className="grid grid-cols-6 gap-1 text-center tabular-nums">
                    {votes.byEpoch.map((row) => (
                      <li key={row.epoch}>
                        <span className="block font-semibold">{row.count}</span>
                        <span className="text-text-secondary">{row.epoch}</span>
                      </li>
                    ))}
                  </ol>
                </section>
                <section aria-label="Votes with a rationale">
                  <h4 className="font-semibold">Votes with a rationale</h4>
                  <p>
                    {votes.withRationale} of {votes.total}
                  </p>
                </section>
              </>
            )}
            {changes && (
              <section aria-label="Delegation changes">
                <h4 className="font-semibold">Delegation changes</h4>
                <p className="text-text-secondary">
                  Epochs {changes.fromEpoch}–{changes.toEpoch}
                </p>
                <p>
                  Joined {changes.joined} · Left {changes.left}
                </p>
                <p>
                  Net voting power:{' '}
                  {changes.netLovelace === null ? (
                    'Unavailable'
                  ) : (
                    <>
                      <span>{positive && '+'}</span>
                      <AdaAmount
                        value={lovelaceAdaValue(changes.netLovelace)}
                      />
                    </>
                  )}
                </p>
              </section>
            )}
            <div className="border-border-subtle text-text-secondary border-t pt-3">
              <p>
                Figure coverage is not verified. The list and figures can
                reflect different source revisions.
              </p>
              <p>
                {data.sourceUpdatedAt ? (
                  <>
                    Figure inputs last changed{' '}
                    <DateValue value={data.sourceUpdatedAt} />.
                  </>
                ) : (
                  'Figure source update time is unavailable.'
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
export function TimelineFiguresLayout({
  id,
  page,
  figuresSource = page,
  initialLoad,
  error,
  children,
}: {
  id: string | string[] | undefined;
  page?: DRepTimelinePage;
  figuresSource?: Pick<DRepTimelinePage, 'figuresRevision' | 'chainEpoch'>;
  initialLoad: boolean;
  error: boolean;
  children: ReactNode;
}) {
  const figures = useGetDRepTimelineFiguresQuery(
    id,
    figuresSource?.figuresRevision,
    figuresSource?.chainEpoch,
  );
  const showSidebar =
    !initialLoad &&
    !error &&
    page?.hasActivity === true &&
    (page.matchingEventCount ?? 0) > 0;
  return (
    <div
      className={
        showSidebar
          ? 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18.75rem]'
          : 'min-w-0'
      }
    >
      <div className="min-w-0">{children}</div>
      {showSidebar && (
        <aside
          className="min-w-0 space-y-4 lg:sticky lg:top-6"
          aria-label="Timeline guide and figures"
        >
          <ReadingTimeline key={String(id)} />
          <TimelineFiguresPanel
            data={figures.data}
            pending={figures.isPending || figures.isFetching}
            error={figures.isError}
            retry={() => {
              void figures.refetch();
            }}
          />
        </aside>
      )}
    </div>
  );
}

function ReadingTimeline() {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-medium border-border-subtle bg-surface-raised text-text-primary border"
    >
      <CollapsibleTrigger
        onKeyDown={(event) => {
          // beta.10 suppresses native keyboard clicks in the browser harness.
          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
            event.preventDefault();
            setOpen((value) => !value);
          }
        }}
        className={`rounded-medium flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left font-semibold ${focusRing}`}
      >
        Reading this timeline <span aria-hidden="true">⌄</span>
      </CollapsibleTrigger>
      <CollapsiblePanel className="text-text-secondary space-y-2 px-4 pb-4 text-sm">
        <p>
          Votes, delegations and on-chain profile updates are Cardano records.
        </p>
        <p>
          Notes are the DRep&apos;s own words, not on chain. A profile claim is
          a 1694.io record.
        </p>
        <p>
          Action titles and links come from the action&apos;s published
          metadata, not an endorsement by 1694.io.
        </p>
      </CollapsiblePanel>
    </Collapsible>
  );
}
