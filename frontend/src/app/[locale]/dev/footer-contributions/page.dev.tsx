'use client';

import { useEffect, useRef } from 'react';
import { FooterContributionRow } from '@/components/layout/FooterContributionRow';
import { ReportButton } from '@/components/reports/ReportProvider';
import type { FooterContributions } from '@/components/layout/footerContributions';

const sample = <p>Browser test fixture. No data will be submitted.</p>;
const contributions = {
  translations: {
    headline: { label: 'Supported languages', state: 'available', value: '6' },
    groups: [
      {
        label: 'Approved reviewers',
        metrics: [
          { label: 'German', state: 'available', value: '0' },
          { label: 'Japanese', state: 'unavailable' },
        ],
      },
    ],
    dialog: sample,
  },
  sponsorship: {
    headline: { label: 'Current balance · Preview', state: 'loading' },
    dialog: sample,
  },
  feedback: <ReportButton fullWidth />,
} satisfies FooterContributions;

export default function FooterContributionsPage() {
  const fixture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fixture.current?.setAttribute('data-hydrated', 'true');
  }, []);
  return (
    <div
      ref={fixture}
      data-theme="dark"
      className="bg-surface-sunken text-text-secondary p-space-4"
      data-footer-fixture
    >
      <p>Sample data</p>
      <FooterContributionRow contributions={contributions} />
    </div>
  );
}
