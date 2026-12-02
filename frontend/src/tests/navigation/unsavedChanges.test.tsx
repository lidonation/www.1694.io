import Link from 'next/link';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
let approveDiscard = false;
const agent = createAgent({ allow: (step) => !step.confirm || approveDiscard });
const router = {
  bfcacheId: 'test',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
function Editor() {
  const [text, setText] = useState('');
  const [baseline, setBaseline] = useState('');
  const { markSaved } = useUnsavedChanges({ dirty: text !== baseline });
  const nav = useRouter();
  return (
    <>
      <input
        aria-label="Note"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Link href="/en/learn">Header link</Link>
      <button onClick={() => nav.push('/en/cardano-governance-proposals?x=1')}>
        Programmatic
      </button>
      <button
        onClick={() => {
          markSaved();
          setBaseline(text);
          nav.push('/en/saved');
        }}
      >
        Save
      </button>
      <button onClick={() => setText('Restored draft')}>Restore</button>
    </>
  );
}
function mount() {
  return render(
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          <Editor />
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}
beforeEach(() => {
  approveDiscard = false;
  vi.clearAllMocks();
  history.replaceState({}, '', '/en/editor');
});
function type() {
  const field = screen.getByRole('textbox');
  field.focus();
  fireEvent.change(field, { target: { value: 'Unsent text' } });
  return field;
}
test('dirty note blocks a header link; keep editing restores the field and text', async () => {
  mount();
  const field = type();
  fireEvent.click(screen.getByText('Header link'));
  expect(
    await screen.findByRole('alertdialog', { name: 'Leave without saving?' }),
  ).toBeVisible();
  expect(router.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(field).toHaveFocus());
  expect(field).toHaveValue('Unsent text');
});
test('leave continues the exact programmatic destination once', async () => {
  mount();
  type();
  fireEvent.click(screen.getByText('Programmatic'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Leave without saving' }),
  );
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      '/en/cardano-governance-proposals?x=1',
      undefined,
    ),
  );
});
test('clean and just-saved forms do not warn; a subsequent edit does', async () => {
  mount();
  fireEvent.click(screen.getByText('Programmatic'));
  expect(router.push).toHaveBeenCalled();
  type();
  fireEvent.click(screen.getByText('Save'));
  expect(router.push).toHaveBeenCalledWith('/en/saved', undefined);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  type(); // Same text is saved: still clean.
  expect(
    fireEvent(window, new Event('beforeunload', { cancelable: true })),
  ).toBe(true);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Another edit' },
  });
  expect(
    fireEvent(window, new Event('beforeunload', { cancelable: true })),
  ).toBe(false);
});
test('restored text is guarded; Escape keeps editing', async () => {
  mount();
  fireEvent.click(screen.getByText('Restore'));
  fireEvent.click(screen.getByText('Programmatic'));
  const dialog = await screen.findByRole('alertdialog');
  expect(router.push).not.toHaveBeenCalled();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByRole('textbox')).toHaveValue('Restored draft');
});
test('unmount removes the beforeunload guard', () => {
  const view = mount();
  type();
  expect(
    fireEvent(window, new Event('beforeunload', { cancelable: true })),
  ).toBe(false);
  view.unmount();
  expect(
    fireEvent(window, new Event('beforeunload', { cancelable: true })),
  ).toBe(true);
});

test('dialog controls are named and operable through the UI SDK agent bridge', async () => {
  mount();
  type();
  fireEvent.click(screen.getByText('Programmatic'));
  await screen.findByRole('alertdialog');
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  expect(entries.map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      'Leave without saving?',
      'Keep editing',
      'Leave without saving',
    ]),
  );
  const result = await agent.act({
    steps: [{ ref: 'Keep editing', action: 'press' }],
  });
  expect(result.ok, result.error?.message).toBe(true);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});

test('leaving unsaved work needs approval through the agent bridge; Keep editing does not', async () => {
  mount();
  type();
  fireEvent.click(screen.getByText('Programmatic'));
  await screen.findByRole('alertdialog');
  const leave = agent
    .snapshot()
    .find(
      (entry) =>
        !entry.offPage &&
        entry.component === 'button' &&
        entry.label === 'Leave without saving',
    );
  expect(leave).toBeDefined();
  const steps = [{ ref: leave!.ref, action: 'press' }];
  expect((await agent.act({ steps })).ok).toBe(false);
  expect(router.push).not.toHaveBeenCalled();
  approveDiscard = true;
  const accepted = await agent.act({ steps });
  expect(accepted.ok, accepted.error?.message).toBe(true);
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledExactlyOnceWith(
      '/en/cardano-governance-proposals?x=1',
      undefined,
    ),
  );
});

test('idle pages preserve the native router and have no unload guard; editors activate and release it', () => {
  const add = vi.spyOn(window, 'addEventListener');
  const remove = vi.spyOn(window, 'removeEventListener');
  function Page() {
    const [editing, setEditing] = useState(false);
    return (
      <>
        <button onClick={() => setEditing(!editing)}>Toggle editor</button>
        <AppRouterContext.Consumer>
          {(value) => (
            <span>{value === router ? 'Native router' : 'Guarded router'}</span>
          )}
        </AppRouterContext.Consumer>
        {editing && <Editor />}
      </>
    );
  }
  const view = render(
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          <Page />
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
  try {
    expect(screen.getByText('Native router')).toBeVisible();
    expect(add.mock.calls.some(([type]) => type === 'beforeunload')).toBe(
      false,
    );
    fireEvent.click(screen.getByText('Toggle editor'));
    expect(screen.getByText('Guarded router')).toBeVisible();
    expect(add.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);
    fireEvent.click(screen.getByText('Toggle editor'));
    expect(screen.getByText('Native router')).toBeVisible();
    expect(remove.mock.calls.some(([type]) => type === 'beforeunload')).toBe(
      true,
    );
  } finally {
    view.unmount();
    add.mockRestore();
    remove.mockRestore();
  }
});
