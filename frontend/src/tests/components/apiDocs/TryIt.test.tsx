import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { TryItTarget } from '@/components/apiDocs/spec';
import { TryIt } from '@/components/apiDocs/TryIt';
import { IntlProvider } from '@/components/providers/IntlProvider';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

const base = 'https://preview-api.1694.io';
const list: TryItTarget = {
  path: '/v1/governance-actions',
  parameters: [
    { name: 'page', in: 'query', schema: { default: 1 } },
    { name: 'status', in: 'query', schema: { enum: ['voting', 'enacted'] } },
  ],
};
const request = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset();
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (target = list) =>
  render(
    <IntlProvider locale="en" messages={en}>
      <TryIt base={base} target={target} />
    </IntlProvider>,
  );
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

test('sends what was filled in, without cookies, and shows the answer', async () => {
  request.mockResolvedValue(
    json({ data: [] }, 200, {
      RateLimit: '"burst";r=19;t=10, "day";r=4999;t=9',
    }),
  );
  view();
  expect(screen.getByLabelText('page')).toHaveAttribute('placeholder', '1');
  fireEvent.change(screen.getByLabelText('page'), { target: { value: '2' } });
  await press('Send request');
  expect(request).toHaveBeenCalledExactlyOnceWith(
    `${base}/v1/governance-actions?page=2`,
    { credentials: 'omit', cache: 'no-cache' },
  );
  expect(screen.getByRole('region', { name: 'Answer' }).textContent).toBe(
    '{\n  "data": []\n}',
  );
  expect(screen.getByText('Status 200')).toBeInTheDocument();
  expect(screen.getByText('19 requests left')).toBeInTheDocument();
  vi.useRealTimers();
  await expectNoAxeViolations(document.body);
});

test('a required field with only spaces stays empty, so it is not sent', () => {
  view({
    path: '/v1/dreps/{id}',
    parameters: [{ name: 'id', in: 'path', required: true }],
  });
  const id = screen.getByLabelText('id');
  fireEvent.change(id, { target: { value: '  ' } });
  expect(id).toBeInvalid();
  fireEvent.change(id, { target: { value: ' drep1' } });
  expect(id).toHaveValue('drep1');
});

test('over the limit, counts down and then lets you send again', async () => {
  request.mockResolvedValueOnce(
    json({ statusCode: 429 }, 429, { 'Retry-After': '3' }),
  );
  view();
  // Reading the page first does not make the wait longer.
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  await press('Send request');
  const again = () => screen.getByRole('button', { name: 'Send again' });
  expect(screen.getByText('Status 429')).toBeInTheDocument();
  expect(screen.getByText('You have reached the limit')).toBeInTheDocument();
  expect(
    screen.getByText('You can send again in 3 seconds.'),
  ).toBeInTheDocument();
  expect(again()).toHaveAttribute('aria-disabled', 'true');
  await press('Send again');
  expect(request).toHaveBeenCalledOnce();

  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(
    screen.getByText('You can send again in 1 second.'),
  ).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(screen.queryByText(/You can send again in/)).not.toBeInTheDocument();
  expect(screen.getByText(/You can send again\.$/)).toBeInTheDocument();
  expect(again()).not.toHaveAttribute('aria-disabled', 'true');

  request.mockResolvedValueOnce(json({ data: [] }));
  await press('Send again');
  expect(screen.getByText('Status 200')).toBeInTheDocument();
});

test('a busy API is not called a limit, and a long wait is in minutes', async () => {
  request.mockResolvedValue(json({}, 503, { 'Retry-After': '3600' }));
  view();
  await press('Send request');
  expect(screen.getByText('The API is busy')).toBeInTheDocument();
  expect(
    screen.getByText('You can send again in 60 minutes.'),
  ).toBeInTheDocument();
});

test('says so when nothing answers', async () => {
  request.mockRejectedValue(new TypeError('Failed to fetch'));
  view();
  await press('Send request');
  expect(screen.getByText('No answer')).toBeInTheDocument();
});
