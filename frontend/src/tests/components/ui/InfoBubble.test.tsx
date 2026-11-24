import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { useRef } from 'react';
import { expect, test } from 'vitest';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { expectNoAxeViolations, renderUi } from './helpers';

const agent = createAgent();
function Example({ theme = 'light' }: { theme?: string }) {
  const card = useRef<HTMLDivElement>(null);
  return (
    <div ref={card} data-theme={theme}>
      <InfoBubble
        label="About these amounts"
        title="Approved amounts"
        cardRef={card}
      >
        Only enacted proposals are counted.
      </InfoBubble>
      <InfoBubble
        label="About these votes"
        title="Recorded votes"
        cardRef={card}
      >
        Only on-chain votes are counted.
      </InfoBubble>
      <button>Outside action</button>
    </div>
  );
}

async function open() {
  const trigger = screen.getByRole('button', { name: 'About these amounts' });
  fireEvent.click(trigger);
  const panel = await screen.findByRole('dialog', { name: 'Approved amounts' });
  await waitFor(() => expect(panel).toHaveFocus());
  return { trigger, panel };
}

test('opens by press, not hover, with explicit names and a 20px icon', async () => {
  renderUi(<Example />);
  const trigger = screen.getByRole('button', { name: 'About these amounts' });
  fireEvent.pointerEnter(trigger);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger.querySelector('svg')).toHaveAttribute('width', '20');
  const { panel } = await open();
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(trigger).toHaveAttribute('aria-controls', panel.id);
  expect(panel).toHaveTextContent('Only enacted proposals are counted.');
  expect(panel).not.toHaveAttribute('aria-modal', 'true');
  fireEvent.click(trigger);
  await waitFor(() =>
    expect(trigger).toHaveAttribute('aria-expanded', 'false'),
  );
});

test.each(['Close', 'Escape'])(
  '%s returns focus to the trigger',
  async (method) => {
    renderUi(<Example />);
    const { trigger, panel } = await open();
    if (method === 'Close')
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    else fireEvent.keyDown(panel, { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
);

test('outside press leaves focus on the clicked control', async () => {
  renderUi(<Example />);
  const { trigger } = await open();
  const outside = screen.getByRole('button', { name: 'Outside action' });
  fireEvent.pointerDown(outside, { button: 0 });
  act(() => outside.focus());
  fireEvent.pointerUp(outside, { button: 0 });
  fireEvent.click(outside);
  await waitFor(() =>
    expect(trigger).toHaveAttribute('aria-expanded', 'false'),
  );
  expect(outside).toHaveFocus();
});

test('a second bubble replaces the first without stealing focus', async () => {
  renderUi(<Example />);
  const { trigger } = await open();
  fireEvent.click(screen.getByRole('button', { name: 'About these votes' }));
  const second = await screen.findByRole('dialog', { name: 'Recorded votes' });
  await waitFor(() => expect(second).toHaveFocus());
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

test.each(['light', 'dark'])(
  'open bubble has no automated accessibility violations in %s',
  async (theme) => {
    renderUi(<Example theme={theme} />);
    const { panel } = await open();
    await expectNoAxeViolations(panel);
  },
);

test('the UI SDK bridge can open the named explanation', async () => {
  renderUi(<Example />);
  let result;
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'About these amounts', action: 'press' }],
    });
  });
  expect(result).toMatchObject({ ok: true });
  expect(
    await screen.findByRole('dialog', { name: 'Approved amounts' }),
  ).toBeVisible();
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'About these votes', action: 'press' }],
    });
  });
  expect(result).toMatchObject({ ok: true });
  expect(screen.queryByRole('dialog', { name: 'Approved amounts' })).toBeNull();
  await waitFor(() =>
    expect(
      screen.getByRole('dialog', { name: 'Recorded votes' }),
    ).toHaveFocus(),
  );
});

test.each(['Enter', ' '])(
  'native button keyboard activation opens the bubble (%j)',
  async (key) => {
    renderUi(<Example />);
    const trigger = screen.getByRole('button', { name: 'About these amounts' });
    trigger.focus();
    fireEvent.keyDown(trigger, { key });
    fireEvent.keyUp(trigger, { key });
    // jsdom does not synthesize the native button click from keyboard events.
    fireEvent.click(trigger);
    expect(
      await screen.findByRole('dialog', { name: 'Approved amounts' }),
    ).toBeVisible();
  },
);
