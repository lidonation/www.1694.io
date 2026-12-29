'use client';

import { MandateActionCard } from '@/components/budget/MandateActionCard';
import { mandate } from '@/tests/fixtures/mandate';
import { Button } from '@/components/ui/Button';
import { setPreference } from '@/lib/preferences/store';
import type { MandateActionField } from '@/lib/mandateAction';

const treasury = {
  ...mandate,
  action: {
    ...mandate.action,
    governanceType: 'treasury_withdrawals',
    status: 'enacted',
    enactedEpoch: 577,
    withdrawalTotalLovelace: '12000000000000',
  },
};
const cases: Record<string, MandateActionField> = {
  info: mandate,
  treasury,
  voting: { ...mandate, action: { ...mandate.action, status: 'voting' } },
  missing: {
    availability: 'not imported',
    id: mandate.action.id,
    reason: 'Not indexed',
  },
  partial: {
    ...mandate,
    action: {
      ...mandate.action,
      title: null,
      tallies: [],
      lifecycle: undefined,
    },
  },
  long: {
    ...treasury,
    action: {
      ...treasury.action,
      title:
        'A long source title with an unbroken identifier ' + 'a'.repeat(160),
    },
  },
  unreadable: { availability: 'unreadable' },
  absent: null,
};
export default function MandatePage() {
  return (
    <div className="base_container gap-space-5 py-space-5 flex min-w-0 flex-col">
      <h1 className="type-title-xl">
        Mandate action verification — invented fixture data
      </h1>
      <div className="gap-space-3 flex flex-wrap">
        {(['1694', 'govtool', 'adastat'] as const).map((view) => (
          <Button
            key={view}
            onClick={() => setPreference('governanceActionView', view)}
          >
            {view}
          </Button>
        ))}
      </div>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-theme={theme}
          data-mandate-theme={theme}
          aria-label={theme}
          className="bg-surface-page text-text-primary gap-space-5 p-space-4 flex min-w-0 flex-col"
        >
          {Object.entries(cases).map(([name, value]) => (
            <div
              data-mandate-case={name}
              key={name}
              className="gap-space-5 flex min-w-0 flex-col"
            >
              <div data-form="compact">
                <MandateActionCard mandate={value} compact />
              </div>
              <div data-form="full" className="w-full max-w-[22rem]">
                <MandateActionCard mandate={value} />
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
