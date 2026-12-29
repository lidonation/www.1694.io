'use client';
import { useState } from 'react';
import { TimelineFiguresLayout } from '@/components/molecules/TimelineFiguresLayout';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { Button } from '@/components/ui/Button';

export default function TimelineFiguresVerification() {
  const [filter, setFilter] = useState<string[] | undefined>();
  const list = useGetDRepTimelineQuery('drep_always_abstain', filter);
  let ready = 'loading';
  if (!list.isDRepActivityLoading && !list.isInitialLoad)
    ready = filter ? 'filtered' : 'all';
  return (
    <div
      data-list-ready={ready}
      className="bg-surface-page text-text-primary space-y-space-4 p-space-4 mx-auto max-w-6xl"
    >
      <h1 className="type-title-md">Timeline figures verification</h1>
      <nav aria-label="Profile tabs">
        <a href="#profile">Profile</a> · <a href="#timeline">Timeline</a>
      </nav>
      <Button
        variant="secondary"
        onClick={() => setFilter(filter ? undefined : ['d'])}
      >
        Change filter
      </Button>
      <TimelineFiguresLayout
        id="drep_always_abstain"
        page={list.firstPage}
        figuresSource={list.figuresSource}
        initialLoad={list.isInitialLoad}
        error={list.isError}
      >
        {list.isInitialLoad && <p>Loading list…</p>}
        {!list.isInitialLoad && list.isError && (
          <p>List could not be loaded.</p>
        )}
        {!list.isInitialLoad && !list.isError && (
          <>
            <ol>
              {list.epochs.map((epoch) => (
                <li
                  key={epoch.epochNo}
                  className="border-border-subtle mb-space-4 p-space-4 rounded-medium border"
                >
                  Epoch {epoch.epochNo}
                  <ul>
                    {epoch.items.map((entry) => (
                      <li data-timeline-entry key={entry.id}>
                        {entry.id}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {list.nextCursor && (
              <Button onClick={() => list.setCursor(list.nextCursor!)}>
                Load older activity
              </Button>
            )}
          </>
        )}
      </TimelineFiguresLayout>
      <p data-after-timeline>After the timeline</p>
    </div>
  );
}
