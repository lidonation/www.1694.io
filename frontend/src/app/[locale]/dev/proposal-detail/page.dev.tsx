'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import {
  detailFromEnvelope,
  type ProposalDetailResult,
} from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';

export default function DetailFixture() {
  const [state, setState] = useState('long');
  const value = detailFromEnvelope(envelope)!;
  if (state === 'closed') value.record!.cycle.state = 'closed';
  if (state === 'long') {
    value.record!.title =
      'A long source title for community governance — '.repeat(5);
    value.document!.attributes.bd_psapb!.data!.attributes.problem_statement =
      'addr1' + 'x'.repeat(120);
  }
  const result: ProposalDetailResult =
    state === 'failed' || state === 'not-found'
      ? { status: state }
      : { status: 'found', value };
  return (
    <>
      <div className="gap-space-2 flex flex-wrap">
        {[
          'long',
          'closed',
          'loading',
          'failed',
          'not-found',
          'no-poll',
          'stale',
        ].map((name) => (
          <Button key={name} variant="secondary" onClick={() => setState(name)}>
            {name}
          </Button>
        ))}
      </div>
      <ProposalPage
        id="20"
        result={result}
        loading={state === 'loading'}
        onRetry={() => setState('long')}
        pollState="none"
        freshness={{ stale: true }}
        slots={{
          response: (
            <div className="bg-surface-raised border-border-subtle rounded-large p-space-5 border">
              Response integration slot
            </div>
          ),
          decision:
            state === 'no-poll' ? undefined : <p>Decision integration slot</p>,
          mandate: <p>Mandate integration slot</p>,
          onchain: <p>On-chain integration slot</p>,
          comments: <p>Comments integration slot</p>,
        }}
      />
    </>
  );
}
