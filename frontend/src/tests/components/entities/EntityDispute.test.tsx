import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { EntityDispute } from '@/components/entities/EntityDispute';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/postEntityDispute', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/services/requests/postEntityDispute')
  >()),
  postEntityDispute: send,
}));
const reference = 'dsp_12345678-1234-1234-1234-123456789abc';
let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });
const view = (subject?: 'other') =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <EntityDispute
        slug="kijani-labs"
        name="Kijani Labs"
        initialSubject={subject}
      />
    </NextIntlClientProvider>,
  );
function fill() {
  fireEvent.click(screen.getByRole('radio', { name: 'A detail is wrong' }));
  fireEvent.input(
    screen.getByLabelText('What is wrong and how can it be checked?'),
    { target: { value: 'Compare the public source.' } },
  );
  fireEvent.input(screen.getByLabelText('Your email address'), {
    target: { value: 'person@example.org' },
  });
}
const submit = () =>
  fireEvent.submit(screen.getByRole('form', { name: 'Raise a dispute' }));
beforeEach(() => {
  send.mockReset();
  approve = false;
});

test('five choices, required fields and no sign-in gate; errors appear only after submission', async () => {
  const { container } = view();
  expect(screen.getAllByRole('radio')).toHaveLength(5);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: /sign in/i }),
  ).not.toBeInTheDocument();
  submit();
  expect(send).not.toHaveBeenCalled();
  expect(
    await screen.findByText('Choose what your dispute is about.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Your email address')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(document.activeElement).toHaveAttribute('data-dispute-errors');
  await expectNoAxeViolations(container);
});
test('signed-out send locks once, then focuses the reference and explains privacy and human review', async () => {
  let done!: (value: unknown) => void;
  send.mockReturnValue(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  view();
  fill();
  submit();
  submit();
  expect(send).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith(
    'kijani-labs',
    {
      subject: 'wrong_detail',
      text: 'Compare the public source.',
      email: 'person@example.org',
    },
    'en',
  );
  expect(screen.getByRole('button', { name: /Sending/ })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await act(async () => done({ status: 'sent', reference }));
  expect(
    screen.getByRole('heading', { name: 'Your dispute was sent' }),
  ).toHaveFocus();
  expect(screen.getByText(reference)).toBeInTheDocument();
  expect(
    screen.getByText(/A person at Lido Nation will handle/),
  ).toBeInTheDocument();
  expect(screen.getByText(/profile does not change until/)).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Back to the profile' }),
  ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities/kijani-labs');
});
test.each(['failed', 'reject'] as const)(
  'failure %s retains every field for an explicit retry',
  async (failure) => {
    if (failure === 'reject') send.mockRejectedValueOnce(new Error('offline'));
    else send.mockResolvedValueOnce({ status: 'failed' });
    view();
    fill();
    submit();
    expect(
      await screen.findByText('Could not send your dispute'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Your email address')).toHaveValue(
      'person@example.org',
    );
    expect(
      screen.getByLabelText('What is wrong and how can it be checked?'),
    ).toHaveValue('Compare the public source.');
    expect(
      screen.getByRole('radio', { name: 'A detail is wrong' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(send).toHaveBeenCalledOnce();
    send.mockResolvedValueOnce({ status: 'sent', reference });
    submit();
    expect(await screen.findByText(reference)).toBeInTheDocument();
  },
);
test('rate limit gives a retry time without dropping text or automatically resending', async () => {
  send.mockResolvedValue({ status: 'rate-limited', retryAfterSeconds: 37 });
  view();
  fill();
  submit();
  expect(
    await screen.findByText(/Try again in 37 seconds/, { selector: 'p' }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Your email address')).toHaveValue(
    'person@example.org',
  );
  expect(send).toHaveBeenCalledOnce();
});
test('a preselected subject can still change to another subject', async () => {
  view('other');
  expect(screen.getByRole('radio', { name: 'Something else' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(
    screen.getByRole('radio', { name: 'A linked wallet should not be here' }),
  );
  expect(
    screen.getByRole('radio', { name: 'A linked wallet should not be here' }),
  ).toHaveAttribute('aria-checked', 'true');
});
test('controls are named and operable through the UI SDK bridge', async () => {
  view();
  await waitFor(() =>
    expect(
      agent.snapshot().filter((entry) => !entry.offPage).length,
    ).toBeGreaterThan(0),
  );
  const components = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of components)
    expect(entry.label, entry.component).toBeTruthy();
  const labels = components.map((entry) => entry.label);
  for (const label of [
    'What is it about?',
    'What is wrong and how can it be checked?',
    'Your email address',
    'Send dispute',
  ])
    expect(labels).toContain(label);
  let result!: Awaited<ReturnType<typeof agent.act>>;
  await act(async () => {
    result = await agent.act({
      steps: [
        {
          ref: 'What is it about?',
          action: 'setValue',
          args: ['A detail is wrong'],
        },
        {
          ref: 'What is wrong and how can it be checked?',
          action: 'setValue',
          args: ['Read the source.'],
        },
        {
          ref: 'Your email address',
          action: 'setValue',
          args: ['person@example.org'],
        },
      ],
    });
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(screen.getByLabelText('Your email address')).toHaveValue(
    'person@example.org',
  );
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'Send dispute', action: 'press' }],
    });
  });
  expect(result.ok).toBe(false);
  expect(send).not.toHaveBeenCalled();
  approve = true;
  send.mockResolvedValue({ status: 'sent', reference });
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'Send dispute', action: 'press' }],
    });
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(await screen.findByText(reference)).toBeInTheDocument();
});

test('correcting a field clears its error without moving focus while other errors remain', () => {
  view();
  submit();
  const email = screen.getByLabelText('Your email address');
  email.focus();
  fireEvent.input(email, { target: { value: 'person@example.org' } });
  expect(email).toHaveFocus();
  expect(
    screen.queryByText('Enter a valid email address, such as you@example.org.'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('Choose what your dispute is about.'),
  ).toBeInTheDocument();
});

test('retry timing expires without resubmitting or repeatedly announcing the countdown', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  try {
    send.mockResolvedValue({ status: 'rate-limited', retryAfterSeconds: 2 });
    const { unmount } = view();
    fill();
    await act(async () => submit());
    expect(
      screen.getByText(/Try again in 2 seconds/, { selector: 'p' }),
    ).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(
      screen.getByText(
        'You can try again now. Everything you entered is still here.',
      ),
    ).toBeInTheDocument();
    expect(send).toHaveBeenCalledOnce();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test('an initially unchecked subject can be selected using only arrow keys', () => {
  view();
  const [first, second] = screen.getAllByRole('radio');
  act(() => first.focus());
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  expect(second).toBeChecked();
  expect(second).toHaveFocus();
});
