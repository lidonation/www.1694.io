import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import {
  act,
  fireEvent,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { PollResponse } from '@/components/proposals/PollResponse';
import { PollResponseError, type PollEligibility } from '@/lib/pollResponse';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const eligibility: PollEligibility = {
  canComment: true,
  canRespond: false,
  canChange: true,
  canWithdraw: true,
  reason: 'already_responded',
  reasonText: null,
  drepId: 'server-drep',
  drepName: 'Server DRep',
  votingPowerAda: '42.000001',
  response: { id: '10', vote_result: true },
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
};
function props(
  overrides: Partial<React.ComponentProps<typeof PollResponse>> = {},
) {
  return {
    proposal: 'Libraries',
    cycle: '2026',
    eligibility,
    onPublish: vi.fn(async () => {}),
    onChange: vi.fn(async () => {}),
    onWithdraw: vi.fn(async () => {}),
    onGovtoolSignIn: vi.fn(async () => {}),
    onSignIn: vi.fn(),
    resultHref: '#result',
    ...overrides,
  };
}
function change() {
  fireEvent.click(screen.getByRole('button', { name: 'Change my response' }));
  expect(screen.getByRole('button', { name: 'Review change' })).toBeDisabled();
  fireEvent.click(screen.getByRole('radio', { name: 'No: do not include it' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review change' }));
}
test.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  'capabilities independently gate change=%s withdraw=%s',
  async (canChange, canWithdraw) => {
    renderUi(
      <PollResponse
        {...props({ eligibility: { ...eligibility, canChange, canWithdraw } })}
      />,
    );
    expect(!!screen.queryByRole('button', { name: 'Change my response' })).toBe(
      canChange,
    );
    expect(
      !!screen.queryByRole('button', { name: 'Withdraw my response' }),
    ).toBe(canWithdraw);
    if (!canChange)
      expect(
        screen.getByText(/Changing your response is not available/),
      ).toBeVisible();
    if (!canWithdraw)
      expect(
        screen.getByText(/Withdrawing your response is not available/),
      ).toBeVisible();
  },
);
test('change reviews replacement, cancels safely and sends only the other choice', async () => {
  const p = props();
  renderUi(<PollResponse {...p} />);
  change();
  expect(screen.getByRole('dialog')).toHaveTextContent('Replaces');
  expect(p.onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(
    screen.getByRole('radio', { name: 'No: do not include it' }),
  ).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Review change' }));
  fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
  await screen.findByRole('heading', { name: 'Response changed' });
  expect(p.onChange).toHaveBeenCalledExactlyOnceWith(false);
  expect(p.onPublish).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'You now respond No. It replaced your earlier response, Yes.',
  );
});
test.each(['Keep my response', 'Escape', 'Close'])(
  'withdraw cancellation %s sends nothing and restores focus',
  async (action) => {
    const p = props();
    renderUi(<PollResponse {...p} />);
    const trigger = screen.getByRole('button', {
      name: 'Withdraw my response',
    });
    trigger.focus();
    fireEvent.click(trigger);
    if (action === 'Escape')
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    else
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: action,
        }),
      );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(p.onWithdraw).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger).toHaveFocus());
  },
);
test('withdrawal is confirmation-only, pending cannot dismiss or double send, success forgets previous choice', async () => {
  let finish!: () => void;
  const p = props({
    onWithdraw: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
  });
  renderUi(<PollResponse {...p} />);
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw my response' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'signed message, not a transaction',
  );
  const send = screen.getByRole('button', { name: 'Withdraw response' });
  fireEvent.click(send);
  fireEvent.click(send);
  expect(p.onWithdraw).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole('heading', { name: 'Withdrawing your response' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Close' }),
  ).not.toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeVisible();
  await act(async () => finish());
  expect(
    screen.getByRole('heading', { name: 'Response withdrawn' }),
  ).toBeVisible();
  expect(screen.queryByText(/earlier response, Yes/)).not.toBeInTheDocument();
});
test.each(['change', 'withdraw'] as const)(
  'failed %s explicitly preserves the earlier counted response',
  async (operation) => {
    const reject = vi.fn(async () => {
      throw new PollResponseError('not-published');
    });
    renderUi(
      <PollResponse {...props({ onChange: reject, onWithdraw: reject })} />,
    );
    if (operation === 'change') {
      change();
      fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
    } else {
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw my response' }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw response' }),
      );
    }
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'Your earlier response, Yes, still stands and is still counted.',
      ),
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  },
);
test.each(['change', 'withdraw'] as const)(
  'closed during %s keeps earlier response with result action',
  async (operation) => {
    const reject = vi.fn(async () => {
      throw new PollResponseError('closed');
    });
    renderUi(
      <PollResponse {...props({ onChange: reject, onWithdraw: reject })} />,
    );
    if (operation === 'change') {
      change();
      fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
    } else {
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw my response' }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw response' }),
      );
    }
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'stands and is part of the result',
      ),
    );
    expect(
      screen.queryByRole('button', { name: 'Change my response' }),
    ).not.toBeInTheDocument();
  },
);
test.each(['light', 'dark'])(
  'card, change review and withdrawal confirmation pass axe in %s',
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    const { container } = renderUi(<PollResponse {...props()} />);
    await expectNoAxeViolations(container);
    change();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Withdraw my response' }),
    );
    await expectNoAxeViolations(screen.getByRole('dialog'));
  },
);

test.each(['change', 'withdraw'] as const)(
  'unknown %s outcome never claims the old response still counts or offers blind retry',
  async (operation) => {
    const fail = vi.fn(async () => {
      throw new Error('timeout');
    });
    renderUi(<PollResponse {...props({ onChange: fail, onWithdraw: fail })} />);
    if (operation === 'change') {
      change();
      fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
    } else {
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw my response' }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw response' }),
      );
    }
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'Do not assume your earlier response is unchanged',
      ),
    );
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/still stands and is still counted/),
    ).not.toBeInTheDocument();
  },
);
for (const theme of ['light', 'dark']) {
  test.each([
    'review',
    'changed',
    'declined',
    'refused',
    'change-closed',
    'withdraw',
    'withdrawing',
    'withdrawn',
    'withdraw-refused',
    'withdraw-closed',
  ] as const)(`ten-dialog axe matrix ${theme}: %s`, async (scenario) => {
    document.documentElement.dataset.theme = theme;
    const outcome = scenario.endsWith('closed')
      ? 'closed'
      : scenario.includes('refused')
        ? 'not-published'
        : 'declined';
    const callback = vi.fn(async () => {
      if (scenario === 'withdrawing') await new Promise<void>(() => {});
      if (
        [
          'declined',
          'refused',
          'change-closed',
          'withdraw-refused',
          'withdraw-closed',
        ].includes(scenario)
      )
        throw new PollResponseError(outcome);
    });
    renderUi(
      <PollResponse {...props({ onChange: callback, onWithdraw: callback })} />,
    );
    if (scenario.startsWith('withdraw')) {
      fireEvent.click(
        screen.getByRole('button', { name: 'Withdraw my response' }),
      );
      if (scenario !== 'withdraw')
        fireEvent.click(
          screen.getByRole('button', { name: 'Withdraw response' }),
        );
    } else {
      change();
      if (scenario !== 'review')
        fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
    }
    await act(async () => {});
    const titles = {
      review: 'Change your poll response',
      changed: 'Response changed',
      declined: 'Signature declined',
      refused: 'Change not published',
      'change-closed': 'The poll has closed',
      withdraw: 'Withdraw your poll response?',
      withdrawing: 'Withdrawing your response',
      withdrawn: 'Response withdrawn',
      'withdraw-refused': 'Response not withdrawn',
      'withdraw-closed': 'The poll has closed',
    };
    expect(
      screen.getByRole('dialog', { name: titles[scenario] }),
    ).toBeVisible();
    await expectNoAxeViolations(screen.getByRole('dialog'));
  });
}

test('a late server acknowledgement preserves the successful replacement receipt', async () => {
  const p = props();
  const view = renderUi(<PollResponse {...p} />);
  change();
  fireEvent.click(screen.getByRole('button', { name: 'Publish change' }));
  await screen.findByRole('heading', { name: 'Response changed' });
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PollResponse
        {...p}
        eligibility={{
          ...eligibility,
          response: { id: '10', vote_result: false },
        }}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'It replaced your earlier response, Yes.',
  );
});
test('a kept response never reopens the withdrawal confirmation after a later GovTool sign-in', async () => {
  const expired: PollEligibility = {
    ...eligibility,
    canChange: false,
    canWithdraw: false,
    reason: 'govtool_sign_in_needed',
    response: null,
  };
  let view!: ReturnType<typeof renderUi>;
  const show = (next: PollEligibility) =>
    view.rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PollResponse {...p} eligibility={next} />
      </NextIntlClientProvider>,
    );
  const p = props({
    onGovtoolSignIn: vi.fn(async () => show(eligibility)),
  });
  view = renderUi(<PollResponse {...p} />);
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw my response' }));
  fireEvent.click(screen.getByRole('button', { name: 'Keep my response' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  show(expired);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to GovTool' }));
  await waitFor(() => expect(p.onGovtoolSignIn).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(p.onWithdraw).not.toHaveBeenCalled();
});
test('the replaced and standing response dates come from the latest server write', () => {
  const p = props({
    eligibility: {
      ...eligibility,
      response: {
        id: '10',
        vote_result: true,
        createdAt: '2026-01-05T12:00:00Z',
        updatedAt: '2026-03-09T12:00:00Z',
      },
    },
  });
  renderUi(<PollResponse {...p} />);
  expect(screen.getByText('Published: March 9, 2026')).toBeVisible();
  change();
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'Yes, published March 9, 2026',
  );
});
