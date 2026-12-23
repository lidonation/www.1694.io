import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FooterWithFeedback } from '@/components/layout/FooterWithFeedback';
import {
  ReportButton,
  ReportProvider,
} from '@/components/reports/ReportProvider';
import { expectNoAxeViolations } from './ui/helpers';
import messages from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: vi.fn() }),
}));

const checked = '2026-12-15T10:00:00.000Z';
const counts = { total: 4, open: 3, closed: 1, bug: 2, feature: 2 };
const metrics = { state: 'available', counts, observedAt: checked };
const url = 'https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/42';
const receipt = { state: 'confirmed', iid: 42 };
const work = [
  { title: 'Improve keyboard shortcuts', url, status: 'planned' },
  { title: 'Redraw the epoch chart', url: `${url}0`, status: 'review' },
];
const summary = {
  new: 420,
  fixed: 194,
  active: 126,
  weeks: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5],
  latest: [
    { kind: 'fixed', title: 'Show DRep pictures', url, on: '2026-12-22' },
  ],
};
const action = 'Report a bug or request a feature';

type Turnstile = {
  callback: (token: string) => void;
  'error-callback': () => void;
};
let turnstile: { render: ReturnType<typeof vi.fn>; fails: boolean };
beforeEach(() => {
  window.history.replaceState(null, '', '/en/dreps/list?search=private#mine');
  let tokens = 0;
  turnstile = {
    fails: false,
    render: vi.fn((_: HTMLElement, options: Turnstile) => {
      if (turnstile.fails) options['error-callback']();
      else options.callback(`token-${++tokens}`);
      return 'widget';
    }),
  };
  vi.stubGlobal('turnstile', { render: turnstile.render, remove: vi.fn() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Handle = (path: string, body: unknown) => Response | Promise<Response>;
function view(
  handle: Handle,
  { project = true, followUp = false, paused = (): boolean => false } = {},
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: string, init?: RequestInit) => {
      const activity = address.split('/project-activity')[1];
      if (activity !== undefined)
        return project
          ? Response.json({
              refreshedAt: checked,
              data: activity === '/work' ? work : summary,
            })
          : new Response(null, { status: 503 });
      const path = address.split('/footer/community-feedback')[1];
      if (path === undefined) return Response.json({ state: 'unavailable' });
      if (path === '/metrics')
        return Response.json({ ...metrics, followUpEnabled: followUp });
      if (path === '/form')
        return paused()
          ? new Response(null, { status: 503 })
          : Response.json({ token: 'form-token', siteKey: 'site-key' });
      return handle(path, JSON.parse(String(init?.body)));
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
        <ReportProvider>
          <main>
            <ReportButton />
          </main>
          <FooterWithFeedback />
        </ReportProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const unused: Handle = () => {
  throw new Error('nothing should be sent');
};
const buttonIn = (role: 'main' | 'contentinfo') =>
  within(screen.getByRole(role)).getByRole('button', { name: action });
async function openForm(role: 'main' | 'contentinfo' = 'contentinfo') {
  fireEvent.click(buttonIn(role));
  return within(await screen.findByRole('dialog', { name: action }));
}
type Dialog = ReturnType<typeof within>;
const type = (dialog: Dialog, name: string | RegExp, value: string) =>
  fireEvent.change(dialog.getByRole('textbox', { name }), {
    target: { value },
  });
function fill(dialog: Dialog) {
  fireEvent.click(dialog.getByRole('radio', { name: 'Feature' }));
  type(dialog, 'Short summary', 'Improve keyboard navigation');
  type(dialog, 'What would you like to do?', 'Please add a shortcut.');
}
async function submit(dialog: Dialog, name = 'Send report') {
  const button = dialog.getByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
  fireEvent.click(button);
}

test('the footer card shows the project figures, latest changes and report totals', async () => {
  view(unused);
  const card = (await screen.findByText('420')).closest('article')!;
  expect(card).toHaveTextContent('Help shape 1694.io');
  expect(card).toHaveTextContent('194');
  expect(card).toHaveTextContent('being worked on or reviewed');
  expect(
    within(card).getByRole('img', {
      name: /last 90 days: 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5/,
    }),
  ).toBeVisible();
  expect(within(card).getByText('Show DRep pictures')).toHaveAttribute(
    'lang',
    'en',
  );
  expect(card).toHaveTextContent(
    '4 reports or requests so far: 3 open, 1 closed',
  );
  expect(card).toHaveTextContent('Updated Dec 15, 2026');
  expect(
    within(card).getByRole('link', { name: "See what we're building" }),
  ).toHaveAttribute('href', expect.stringMatching(/\/roadmap$/));
  await expectNoAxeViolations(card);
});

test('the footer card keeps its button and totals without project data', async () => {
  view(unused, { project: false });
  expect(
    await screen.findByText('Project figures are not available right now.'),
  ).toBeVisible();
  expect(await screen.findByText(/reports or requests so far/)).toBeVisible();
  expect(
    (await openForm()).getByRole('textbox', { name: 'Short summary' }),
  ).toBeVisible();
});

test('both buttons open one drawer that keeps its draft and returns focus', async () => {
  view(unused);
  expect(turnstile.render).not.toHaveBeenCalled();
  for (const role of ['main', 'contentinfo'] as const) {
    buttonIn(role).focus();
    const dialog = await openForm(role);
    const summaryField = dialog.getByRole('textbox', { name: 'Short summary' });
    if (role === 'main') type(dialog, 'Short summary', 'Keep me');
    else expect(summaryField).toHaveValue('Keep me');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(buttonIn(role)).toHaveFocus());
  }
});

test('asks by kind, fills in the path only and suggests similar open work', async () => {
  view(unused);
  const dialog = await openForm();
  expect(
    dialog.getByRole('textbox', { name: 'Page address (optional)' }),
  ).toHaveValue('/en/dreps/list');
  expect(
    dialog.getByRole('textbox', {
      name: 'What happened, and what did you expect?',
    }),
  ).toBeVisible();
  expect(
    dialog.getByText(
      /^Your report goes privately to the 1694\.io team\. We review it first and may then make the report public, never your email\./,
    ),
  ).toBeVisible();
  fill(dialog);
  expect(await dialog.findByText('Is it one of these?')).toBeVisible();
  expect(
    dialog.getByRole('link', { name: /Improve keyboard shortcuts/ }),
  ).toHaveAttribute('href', url);
  expect(dialog.queryByText('Redraw the epoch chart')).not.toBeInTheDocument();
  expect(
    dialog.queryByRole('textbox', { name: /email/i }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(screen.getByRole('dialog'));
});

test('keeps a refused draft, sends it again with a new check, and links only a public report', async () => {
  const send = vi
    .fn()
    .mockReturnValueOnce(Response.json({ code: 'links' }, { status: 422 }))
    .mockReturnValueOnce(Response.json({ state: 'retryable' }))
    .mockReturnValueOnce(Response.json(receipt));
  const status = vi.fn(() => Response.json({ ...receipt, url }));
  view((path, body) => (path === '/status' ? status() : send(body)));
  let dialog = await openForm();
  fill(dialog);
  type(dialog, 'Page address (optional)', 'the DRep list');
  await submit(dialog);
  expect(
    await dialog.findByText('Enter an address without spaces.'),
  ).toBeVisible();
  expect(send).not.toHaveBeenCalled();
  type(dialog, 'Page address (optional)', '/en/dreps/list');
  await submit(dialog);
  const alert = await dialog.findByRole('alert');
  expect(alert).toHaveTextContent('up to 3 links');
  expect(alert).toHaveFocus();
  await submit(dialog, 'Send again');
  await dialog.findByText(/couldn't file your report/);
  await submit(dialog, 'Send again');
  expect(await dialog.findByText(/Its number is 42/)).toHaveFocus();
  expect(dialog.queryByRole('link')).not.toBeInTheDocument();
  expect(dialog.getByText(/private while the team reviews/)).toBeVisible();

  const [first, , last] = send.mock.calls.map(([body]) => body);
  expect(first).toEqual({
    receiptId: expect.any(String),
    kind: 'feature',
    title: 'Improve keyboard navigation',
    details: 'Please add a shortcut.',
    page: '/en/dreps/list',
    website: '',
    formToken: 'form-token',
    turnstile: 'token-1',
  });
  expect(last).toEqual({ ...first, turnstile: 'token-3' });

  fireEvent.click(dialog.getByRole('button', { name: /close/i }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  dialog = await openForm();
  expect(
    await dialog.findByRole('link', { name: /View report 42/ }),
  ).toHaveAttribute('href', url);
});

test('never sends without the check, and offers to run it again', async () => {
  const send = vi.fn(() => Response.json(receipt));
  turnstile.fails = true;
  view(send);
  const dialog = await openForm();
  expect(
    await dialog.findByText(/couldn't run the check that you're a person/),
  ).toBeVisible();
  fill(dialog);
  turnstile.fails = false;
  await submit(dialog, 'Send again');
  await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2));
  expect(send).not.toHaveBeenCalled();
  await submit(dialog);
  expect(await dialog.findByText(/Its number is 42/)).toBeVisible();
  expect(send).toHaveBeenCalledOnce();
});

test('keeps the draft while reports are paused and recovers on request', async () => {
  let paused = true;
  view(unused, { paused: () => paused });
  const dialog = await openForm();
  fill(dialog);
  expect(await dialog.findByText(/can't be sent right now/)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Send report' })).toBeDisabled();
  expect(turnstile.render).not.toHaveBeenCalled();
  paused = false;
  fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
  await waitFor(() =>
    expect(dialog.getByRole('button', { name: 'Send report' })).toBeEnabled(),
  );
  expect(dialog.getByRole('textbox', { name: 'Short summary' })).toHaveValue(
    'Improve keyboard navigation',
  );
});

test('requests private follow-up separately from the report and resends by capability', async () => {
  const send = vi.fn();
  const resend = vi.fn();
  view(
    (path, body) => {
      if (path === '/mail/resend') {
        resend(body);
        return new Response(null, { status: 204 });
      }
      send(body);
      return Response.json(receipt);
    },
    { followUp: true },
  );
  const dialog = await openForm();
  await dialog.findByRole('textbox', { name: 'Email for updates (optional)' });
  fill(dialog);
  type(dialog, 'Email for updates (optional)', 'private@example.test');
  await submit(dialog);
  await dialog.findByText(/Its number is 42/);
  expect(send).toHaveBeenCalledOnce();
  const sent = send.mock.calls[0][0];
  expect(sent.followUp).toEqual({
    email: 'private@example.test',
    resendKey: expect.any(String),
  });
  fireEvent.click(
    dialog.getByRole('button', { name: 'Resend verification link' }),
  );
  await dialog.findByText('If a new link can be sent, it will arrive shortly.');
  expect(resend).toHaveBeenCalledExactlyOnceWith({
    receiptId: sent.receiptId,
    resendKey: sent.followUp.resendKey,
  });
});

test('checks an ambiguous attempt by original receipt without sending a second creation request', async () => {
  const writes = vi.fn();
  const status = vi.fn();
  view((path, body) => {
    if (path === '/status') {
      status(body);
      return Response.json(receipt);
    }
    writes(body);
    throw new Error('browser did not receive a response');
  });
  const dialog = await openForm();
  fill(dialog);
  await submit(dialog);
  await dialog.findByText("We're checking whether your report was received.");
  expect(
    dialog.queryByRole('button', { name: /send/i }),
  ).not.toBeInTheDocument();
  expect(
    await dialog.findByText(/Its number is 42/, {}, { timeout: 3500 }),
  ).toBeVisible();
  expect(writes).toHaveBeenCalledOnce();
  expect(status).toHaveBeenCalledExactlyOnceWith({
    receiptId: writes.mock.calls[0][0].receiptId,
  });
});

test('says why an unconfirmed report could not be sent again, and keeps its draft', async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error('no response'))
    .mockReturnValueOnce(
      Response.json({ code: 'verification-unavailable' }, { status: 503 }),
    )
    .mockReturnValueOnce(Response.json(receipt));
  view((path, body) =>
    path === '/status' ? Response.json({ state: 'missing' }) : send(body),
  );
  const dialog = await openForm();
  fill(dialog);
  await submit(dialog);
  await dialog.findByText(/haven't found your report/, {}, { timeout: 3500 });
  await submit(dialog, 'Send again');
  const alert = await dialog.findByRole('alert');
  expect(alert).toHaveTextContent("haven't found your report");
  expect(alert).toHaveTextContent("couldn't run the check");
  await waitFor(() => expect(alert).toHaveFocus());
  expect(dialog.getByRole('textbox', { name: 'Short summary' })).toHaveValue(
    'Improve keyboard navigation',
  );
  await submit(dialog, 'Send again');
  expect(await dialog.findByText(/Its number is 42/)).toBeVisible();
  const ids = send.mock.calls.map(([body]) => body.receiptId);
  expect(new Set(ids).size).toBe(1);
});

test('says so when the check itself fails while a report is unconfirmed', async () => {
  const send = vi.fn(() => {
    // The next check, asked for after this attempt, does not load.
    turnstile.fails = true;
    throw new Error('no response');
  });
  view((path) =>
    path === '/status' ? Response.json({ state: 'missing' }) : send(),
  );
  const dialog = await openForm();
  fill(dialog);
  await submit(dialog);
  await dialog.findByText(/haven't found your report/, {}, { timeout: 3500 });
  expect(await dialog.findByText(/couldn't run the check/)).toBeVisible();
  turnstile.fails = false;
  await submit(dialog, 'Send again');
  await waitFor(() =>
    expect(
      dialog.queryByText(/couldn't run the check/),
    ).not.toBeInTheDocument(),
  );
  expect(send).toHaveBeenCalledOnce();
});
