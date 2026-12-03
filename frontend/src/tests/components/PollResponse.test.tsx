import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderUi } from './ui/helpers';
import type { PollEligibility } from '@/lib/pollResponse';
import { PollResponse } from '@/components/proposals/PollResponse';
const eligibility: PollEligibility = {
  canComment: true,
  canRespond: true,
  canChange: false,
  canWithdraw: false,
  reason: null,
  reasonText: null,
  drepId: 'drep1server',
  drepName: 'Server DRep',
  votingPowerAda: '42.000001',
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
};
test('only Publish sends the choice; review is disabled until selection', async () => {
  const publish = vi.fn(async () => {});
  renderUi(
    <PollResponse
      proposal="Libraries"
      cycle="2026"
      eligibility={eligibility}
      onPublish={publish}
      onSignIn={vi.fn()}
      onGovtoolSignIn={vi.fn()}
      resultHref="#result"
    />,
  );
  expect(
    screen.getByRole('button', { name: 'Review response' }),
  ).toBeDisabled();
  fireEvent.click(
    screen.getByRole('radio', {
      name: 'Yes: include it in the next Cardano budget',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review response' }));
  expect(publish).not.toHaveBeenCalled();
  expect(
    screen.getByRole('heading', {
      name: 'Publish your poll response',
      level: 2,
    }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Publish response' }));
  expect(publish).toHaveBeenCalledWith(true);
});

import { act, within } from '@testing-library/react';
import { PollResponseError, type PollFailure } from '@/lib/pollResponse';
import { expectNoAxeViolations } from './ui/helpers';
import { createAgent } from '@ui-sdk/react/agent';
function props(
  overrides: Partial<React.ComponentProps<typeof PollResponse>> = {},
) {
  return {
    proposal: 'Libraries',
    cycle: '2026',
    eligibility,
    onPublish: vi.fn(async () => {}),
    onSignIn: vi.fn(),
    onGovtoolSignIn: vi.fn(async () => {}),
    resultHref: '#result',
    ...overrides,
  };
}
function chooseAndReview() {
  fireEvent.click(
    screen.getByRole('radio', {
      name: 'Yes: include it in the next Cardano budget',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review response' }));
}
test.each(['signed_out', 'not_a_drep', 'unavailable'] as const)(
  'ineligible %s never offers review or a radio, and renders the server reason verbatim',
  async (reason) => {
    const p = props({
      eligibility: {
        ...eligibility,
        canRespond: false,
        reason,
        reasonText: 'Server explanation, not a wallet claim.',
      },
    });
    const { container } = renderUi(<PollResponse {...p} />);
    expect(
      screen.getByText('Server explanation, not a wallet claim.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Review response' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  },
);
test('publishing cannot be sent twice, dismissed with Escape, or closed; successful response replaces the card', async () => {
  let finish: () => void;
  const p = props({
    onPublish: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
  });
  renderUi(<PollResponse {...p} />);
  chooseAndReview();
  const publish = screen.getByRole('button', { name: 'Publish response' });
  fireEvent.click(publish);
  fireEvent.click(publish);
  expect(p.onPublish).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole('heading', { name: 'Publishing your response', level: 2 }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Close' }),
  ).not.toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeVisible();
  await expectNoAxeViolations(screen.getByRole('dialog'));
  await act(async () => finish());
  expect(
    screen.getByRole('heading', { name: 'Response published', level: 2 }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Your response', level: 2 }),
  ).toBeVisible();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
});
test.each([
  ['not-published', 'Response not published'],
  ['declined', 'Signature declined'],
  ['ended', 'GovTool sign-in ended'],
  ['closed', 'The poll has closed'],
  ['uncertain', 'Response not published'],
] as [PollFailure, string][])(
  'outcome %s is named, accessible, and retains the selected choice',
  async (outcome, title) => {
    renderUi(
      <PollResponse
        {...props({
          onPublish: vi.fn(async () => {
            throw new PollResponseError(outcome);
          }),
        })}
      />,
    );
    chooseAndReview();
    fireEvent.click(screen.getByRole('button', { name: 'Publish response' }));
    await screen.findByRole('heading', { name: title, level: 2 });
    if (outcome !== 'closed') {
      expect(
        screen.getByRole('radio', {
          name: 'Yes: include it in the next Cardano budget',
        }),
      ).toBeChecked();
    } else expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).queryByRole('button', { name: 'Publish response' }),
    ).not.toBeInTheDocument();
    if (outcome === 'uncertain')
      expect(
        within(dialog).queryByRole('button', { name: 'Try again' }),
      ).not.toBeInTheDocument();
    await expectNoAxeViolations(dialog);
  },
);
test('GovTool authentication shows both proof steps, cancellation is recoverable and late completion cannot publish', async () => {
  let finish: () => void;
  const onPublish = vi.fn(async () => {});
  const onGovtoolSignIn = vi.fn(async (progress) => {
    progress('drep');
    await new Promise<void>((r) => {
      finish = r;
    });
  });
  renderUi(
    <PollResponse
      {...props({
        eligibility: {
          ...eligibility,
          canRespond: false,
          reason: 'govtool_sign_in_needed',
          reasonText: 'Server asks for proof',
        },
        onGovtoolSignIn,
        onPublish,
      })}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to GovTool' }));
  expect(
    screen.getByRole('heading', { name: 'Waiting for your wallet', level: 2 }),
  ).toBeVisible();
  expect(screen.getByText('1. Sign with your stake key')).toBeVisible();
  expect(screen.getByText('2. Sign with your DRep key')).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expectNoAxeViolations(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(
    screen.getByRole('heading', { name: 'Signature declined', level: 2 }),
  ).toBeVisible();
  await act(async () => finish());
  expect(onPublish).not.toHaveBeenCalled();
  expect(
    screen.getByRole('heading', { name: 'Signature declined', level: 2 }),
  ).toBeVisible();
});
test('an existing closed response is read-only and an open response never says final', () => {
  const { rerender } = renderUi(
    <PollResponse
      {...props({
        eligibility: {
          ...eligibility,
          response: { id: '10', vote_result: false },
        },
      })}
    />,
  );
  expect(screen.getByRole('heading', { name: 'Your response' })).toBeVisible();
  expect(screen.queryByText(/final/i)).not.toBeInTheDocument();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PollResponse
        {...props({
          closed: true,
          eligibility: {
            ...eligibility,
            reason: 'poll_closed',
            canRespond: false,
            response: { id: '10', vote_result: false },
          },
        })}
      />
      ,
    </NextIntlClientProvider>,
  );
  expect(screen.getByText(/this response is final/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Review response' }),
  ).not.toBeInTheDocument();
});
test('the review uses server identity, exact power, h2 and a named dialog with no h1', async () => {
  renderUi(<PollResponse {...props()} />);
  chooseAndReview();
  const dialog = screen.getByRole('dialog', {
    name: 'Publish your poll response',
  });
  expect(within(dialog).getByText(/Server DRep · drep1server/)).toBeVisible();
  expect(dialog.textContent).toContain('42.000001');
  expect(within(dialog).getAllByRole('heading', { level: 2 })).toHaveLength(1);
  expect(
    within(dialog).queryByRole('heading', { level: 1 }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(dialog);
});
test('an agent can discover radio meanings and the disabled review action', () => {
  renderUi(<PollResponse {...props()} />);
  const snapshot = createAgent().snapshot();
  expect(JSON.stringify(snapshot)).toContain('Review response');
  expect(JSON.stringify(snapshot)).toContain(
    'Yes: include it in the next Cardano budget',
  );
});
test.each(['light', 'dark'])(
  'card and review retain accessible semantics in %s theme',
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    const { container } = renderUi(<PollResponse {...props()} />);
    await expectNoAxeViolations(container);
    chooseAndReview();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    delete document.documentElement.dataset.theme;
  },
);

test('closed readers without a response get a read-only explanation, not a claim that they responded', () => {
  renderUi(
    <PollResponse
      {...props({
        closed: true,
        eligibility: {
          ...eligibility,
          canRespond: false,
          response: null,
          reason: 'signed_out',
        },
      })}
    />,
  );
  expect(
    screen.getByText(
      'This poll is closed. You can read the proposal and see the result.',
    ),
  ).toBeVisible();
  expect(screen.queryByText(/this response is final/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sign in' }),
  ).not.toBeInTheDocument();
});
