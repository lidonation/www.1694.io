'use client';

import { useState } from 'react';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { ProfileDetails } from '@/components/profiles/ProfileDetails';
import { TimelineEntry } from '@/components/timeline/TimelineEntry';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { drepVoteReference } from '@/lib/governanceReference';
import { votesRow } from '@/tests/fixtures/votes';
import {
  timelineFixturePage,
  TIMELINE_TEST_ID,
} from '@/tests/fixtures/timeline';

export default function LargeDesktopGallery() {
  const [links, setLinks] = useState(true);
  const action = votesRow(1);
  const reference = drepVoteReference(action);
  const note = timelineFixturePage().epochs[0].items.find(
    (entry) => entry.type === 'note',
  )!;
  return (
    <div className="space-y-space-6 py-space-6">
      <h1 className="type-title-xl">Large-desktop layout verification</h1>
      <p>Synthetic layout fixtures, not chain acceptance.</p>
      <Button onClick={() => setLinks((value) => !value)}>
        Toggle links fixture
      </Button>
      <ProfileDetails
        state={{
          kind: 'present',
          body: {
            objectives:
              'A bounded statement. '.repeat(40) +
              ' [Read statement](https://example.org/statement)',
            references: links
              ? [{ label: 'Website', uri: 'https://example.org' }]
              : [],
          },
        }}
        votingCards={
          <section className="bg-surface-raised border-border-subtle p-space-5 min-h-72 border">
            <h3>Voting record fixture</h3>
            <Button>Voting fixture action</Button>
          </section>
        }
        ownerContent={
          <section className="bg-surface-raised border-border-subtle p-space-5 border">
            <h3>Owner fixture</h3>
            <Button>Owner fixture action</Button>
          </section>
        }
      />
      <div className="wide:gap-space-7 gap-space-5 grid min-w-0 lg:grid-cols-[minmax(0,1fr)_18.75rem]">
        <div className="space-y-space-5 min-w-0" data-large-cards="">
          <GovernanceReferenceCard
            reference={reference}
            tally={<GovernanceTallyRows tally={action} />}
          />
          <GovernanceReferenceCard
            reference={{ ...reference, found: false, rationale: null }}
            tally={<></>}
          />
          <GovernanceReferenceCompact reference={reference} />
          <GovernanceReferenceCompact
            reference={{ ...reference, rationale: null }}
          />
          <ul>
            <TimelineEntry entry={note} drepId={TIMELINE_TEST_ID} />
          </ul>
        </div>
        <aside className="lg:sticky-rail min-w-0">
          <h2>Side column fixture</h2>
        </aside>
      </div>
      {(['wallet', 'preferences', 'rationale'] as const).map((size) => (
        <Modal
          key={size}
          size={size}
          title={`${size} fixture`}
          trigger={<Button>{`Open ${size}`}</Button>}
        >
          <p>Fixed-width dialog.</p>
        </Modal>
      ))}
    </div>
  );
}
