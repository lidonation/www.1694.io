import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Badge } from '@/components/ui/Badge';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { Alert } from '@/components/ui/Alert';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import type { StatusKind } from '@/components/ui/feedback.types';
import { expectNoAxeViolations, renderUi } from './helpers';

const kinds: StatusKind[] = ['neutral', 'info', 'success', 'warning', 'danger'];

test.each(kinds)('%s badge has a word and a non-colour mark', (kind) => {
  renderUi(<Badge kind={kind}>Active</Badge>);
  const badge = screen.getByText('Active');
  const mark = badge.parentElement?.querySelector('[aria-hidden="true"]');
  expect(mark).toHaveAttribute(
    'data-mark',
    ['neutral', 'success'].includes(kind) ? 'dot' : 'square',
  );
});

test.each(['dash', 'ring', 'tick'] as const)(
  'a %s mark replaces the implied one and stays decorative',
  (mark) => {
    renderUi(
      <Badge kind="success" mark={mark}>
        Voted
      </Badge>,
    );
    const drawn = screen
      .getByText('Voted')
      .parentElement?.querySelector('[aria-hidden="true"]');
    expect(drawn).toHaveAttribute('data-mark', mark);
  },
);

test('an outlined badge keeps its word and mark and drops the fill', () => {
  renderUi(
    <Badge kind="neutral" mark="ring" outlined>
      Did not vote
    </Badge>,
  );
  const badge = screen.getByText('Did not vote').parentElement!;
  expect(badge).toHaveAttribute('data-outlined', 'true');
  expect(badge.className).toContain('bg-transparent');
  expect(badge.className).not.toContain('bg-border-subtle');
});

test('network pills name the network, without a logo or icon', () => {
  renderUi(
    <>
      <NetworkLabel network="mainnet" />
      <NetworkLabel network="preview" />
    </>,
  );
  expect(screen.getByText('Mainnet')).toBeVisible();
  expect(screen.getByText('Preview')).toBeVisible();
  expect(document.querySelector('svg')).toBeNull();
});

test.each(['info', 'warning', 'danger', 'success'] as const)(
  '%s alert announces its title and sentence',
  (kind) => {
    renderUi(
      <Alert kind={kind} title="Source unavailable">
        Try again in a moment.
      </Alert>,
    );
    const alert = screen.getByRole(kind === 'danger' ? 'alert' : 'status');
    expect(alert).toHaveTextContent('Source unavailable');
    expect(alert).toHaveTextContent('Try again in a moment.');
    expect(alert).toHaveClass('border');
  },
);

test('state panel offers up to two working recovery actions', () => {
  const retry = vi.fn();
  renderUi(
    <StatePanel
      title="Could not load"
      actions={[
        { children: 'Retry', onClick: retry },
        { children: 'Clear filters', variant: 'secondary' },
      ]}
    >
      Please try again.
    </StatePanel>,
  );
  expect(
    screen.getByRole('heading', { name: 'Could not load' }).parentElement,
  ).toHaveTextContent('Please try again.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getAllByRole('button')).toHaveLength(2);
});

test('loading region has visible words, with decorative layout blocks', () => {
  renderUi(
    <LoadingPlaceholder label="Loading DReps…">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-1/2" />
    </LoadingPlaceholder>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading DReps…');
  expect(screen.getByText('Loading DReps…')).toBeVisible();
  expect(document.querySelectorAll('[data-skeleton]')).toHaveLength(2);
  for (const block of document.querySelectorAll('[data-skeleton]')) {
    expect(block).toHaveAttribute('aria-hidden', 'true');
    expect(block).toHaveClass('bg-border-subtle');
  }
});

test.each(['light', 'dark'])(
  'feedback components have no automated accessibility violations in %s',
  async (theme) => {
    const { container } = renderUi(
      <div data-theme={theme}>
        {kinds.map((kind) => (
          <Badge key={kind} kind={kind}>
            {kind}
          </Badge>
        ))}
        <NetworkLabel network="mainnet" />
        <NetworkLabel network="preview" />
        {(['info', 'warning', 'danger', 'success'] as const).map((kind) => (
          <Alert key={kind} kind={kind} title="Data source">
            Read from the chain.
          </Alert>
        ))}
        <StatePanel title="No DReps found">Try another search.</StatePanel>
        <LoadingPlaceholder label="Loading DReps…">
          <Skeleton className="h-4" />
        </LoadingPlaceholder>
      </div>,
    );
    await expectNoAxeViolations(container);
  },
);
