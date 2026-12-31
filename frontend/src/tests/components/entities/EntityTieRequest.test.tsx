import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityTieRequest } from '@/components/entities/EntityTieRequest';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
const id = canonicalGovernanceActionId('a'.repeat(64) + '#1')!;
const receipt = {
  id: '12345678-1234-4234-8234-123456789012',
  submittedAt: '2026-12-07T10:00:00Z',
  action: { ref: 'a'.repeat(64) + '#1', id, title: 'Training' },
};
afterEach(() => vi.unstubAllGlobals());
function view() {
  const sent = vi.fn();
  const close = vi.fn();
  return {
    ...renderUi(
      <EntityTieRequest
        slug="kijani-labs"
        name="Kijani Labs"
        onClose={close}
        onSent={sent}
      />,
    ),
    sent,
    close,
  };
}
function fill() {
  fireEvent.input(
    screen.getByLabelText('The action: its id or its 1694.io address'),
    {
      target: { value: `https://1694.io/en/cardano-governance-actions/${id}` },
    },
  );
  fireEvent.input(
    screen.getByLabelText('Why it should be tied to Kijani Labs'),
    { target: { value: 'We wrote it.' } },
  );
}
test('validates required fields and HTTPS, sends only after Send, and explains the private sent state', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(receipt));
  vi.stubGlobal('fetch', fetch);
  const { sent, container } = view();
  expect(
    screen.getByRole('dialog', { name: 'Ask us to tie an action' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(fetch).not.toHaveBeenCalled();
  fill();
  fireEvent.input(screen.getByLabelText('A page that shows it (optional)'), {
    target: { value: 'our report' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText(
    'Use an https:// address without a username or password.',
  );
  fireEvent.input(screen.getByLabelText('A page that shows it (optional)'), {
    target: { value: 'http://example.test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(fetch).not.toHaveBeenCalled();
  expect(
    await screen.findByText(
      'Use an https:// address without a username or password.',
    ),
  ).toBeVisible();
  fireEvent.input(screen.getByLabelText('A page that shows it (optional)'), {
    target: { value: 'https://example.test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText('Request sent');
  expect(sent).toHaveBeenCalledWith(receipt);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    actionId: id,
    statement: 'We wrote it.',
    evidenceUrl: 'https://example.test',
  });
  expect(screen.getByText(/Nothing is published until they tie/)).toBeVisible();
  await expectNoAxeViolations(container);
});
test('a missing action and failed send keep the writing; Cancel never submits', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const { close } = view();
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findAllByText(/We could not find this action/);
  expect(
    screen.getByLabelText('Why it should be tied to Kijani Labs'),
  ).toHaveValue('We wrote it.');
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText('We could not send your request');
  expect(
    screen.getByLabelText('Why it should be tied to Kijani Labs'),
  ).toHaveValue('We wrote it.');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(fetch).toHaveBeenCalledTimes(2);
});
