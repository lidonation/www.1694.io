import type { ProposalPollTally } from '@/hooks/useProposalPollTally';
import { beforeEach, expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { ProposalDecision } from '@/components/proposals/ProposalDecision';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
const result = vi.hoisted(() => ({
  data: undefined as ProposalPollTally | undefined,
  isError: false,
  error: null as Error | null,
  refetch: vi.fn(),
}));
const hook = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useProposalPollTally', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useProposalPollTally')>()),
  useProposalPollTally: (id: unknown) => {
    hook(id);
    return result;
  },
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams('view=responses'),
}));
beforeEach(() => {
  hook.mockClear();
  result.data = undefined;
  result.isError = false;
  result.error = null;
});
test.each([
  'committee',
  'dao-member-vote',
  'operating-group',
  'none-published',
])('address cannot force poll or response reads for %s', async (kind) => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.group.mechanism = { kind, title: 'Decision' };
  const { container } = renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(hook).toHaveBeenCalledWith(undefined);
  expect(screen.queryByText('Responses by DRep')).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('reads tally directly, not mutable poll-presence data that could hide a stored final', async () => {
  const detail = detailFromEnvelope(envelope)!;
  result.data = {
    proposalId: '20',
    pollId: '4',
    state: 'final',
    snapshot: 'immutable-close',
    totalPowerAda: '100',
    shareBasis: 'known_power',
    yes: { count: 1, powerAda: '80', sharePercent: '80', unknownPowerCount: 0 },
    no: { count: 1, powerAda: '20', sharePercent: '20', unknownPowerCount: 0 },
    responders: [],
  };
  detail.record!.cycle.state = 'closed';
  const { container } = renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(hook).toHaveBeenCalledWith('20');
  expect(screen.getByText('Closed · final result')).toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('open cycle never calls a result final', () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.cycle.state = 'open';
  result.data = {
    proposalId: '20',
    pollId: '4',
    state: 'final',
    snapshot: 'close',
    totalPowerAda: null,
    shareBasis: 'known_power',
    yes: { count: 0, powerAda: null, sharePercent: null, unknownPowerCount: 0 },
    no: { count: 0, powerAda: null, sharePercent: null, unknownPowerCount: 0 },
    responders: [],
  };
  const { container } = renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(container.textContent).not.toMatch(/final/i);
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});
test('a closed Ekklesia ballot decides a synced proposal; no 1694 or GovTool tally is read', async () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.cycle.state = 'closed';
  detail.record!.upstreamPoll = {
    yesShare: 75.04,
    responses: 104,
    state: 'historical-final',
    certifiedAt: null,
  };
  const { container } = renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(hook).toHaveBeenCalledWith(undefined);
  expect(screen.getByText('Historical final result')).toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('a live upstream tally does not replace the 1694 poll while voting is open', () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.upstreamPoll = {
    yesShare: 50,
    responses: 2,
    state: 'live',
    certifiedAt: null,
  };
  renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(hook).toHaveBeenCalledWith('20');
});
test('a proposal with its own 1694 poll keeps it, even after Ekklesia certifies', () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.poll = { proposalId: '20' };
  detail.record!.upstreamPoll = {
    yesShare: 50,
    responses: 2,
    state: 'certified',
    certifiedAt: '2026-06-19T15:47:55.674Z',
  };
  renderUi(<ProposalDecision id="20" detail={detail} />);
  expect(hook).toHaveBeenCalledWith('20');
});
