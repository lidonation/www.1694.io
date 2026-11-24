import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Tabs } from '@/components/ui/Tabs';
import { expectNoAxeViolations, renderUi } from './helpers';

const tabs = [
  { value: 'profile', label: 'Profile', content: 'Profile panel' },
  { value: 'timeline', label: 'Timeline', content: 'Timeline panel' },
  { value: 'votes', label: 'Votes', content: 'Votes panel' },
  { value: 'delegators', label: 'Delegators', content: 'Delegators panel' },
];

function press(key: string) {
  act(() => {
    fireEvent.keyDown(document.activeElement as Element, { key });
  });
}

describe('Tabs', () => {
  test('a named tab list shows the selected panel', () => {
    renderUi(
      <Tabs label="DRep sections" tabs={tabs} defaultValue="timeline" />,
    );
    expect(
      screen.getByRole('tablist', { name: 'DRep sections' }),
    ).toBeInTheDocument();
    const selected = screen.getByRole('tab', { name: 'Timeline' });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('tabpanel', { name: 'Timeline' }),
    ).toHaveTextContent('Timeline panel');
  });

  test('arrow keys, Home and End move between tabs and select them', () => {
    const onValueChange = vi.fn();
    renderUi(
      <Tabs label="DRep sections" tabs={tabs} onValueChange={onValueChange} />,
    );
    act(() => screen.getByRole('tab', { name: 'Profile' }).focus());
    press('ArrowRight');
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Timeline' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    press('End');
    expect(screen.getByRole('tab', { name: 'Delegators' })).toHaveFocus();
    press('Home');
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveFocus();
    press('ArrowLeft');
    expect(screen.getByRole('tab', { name: 'Delegators' })).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith('delegators');
  });

  test('selection is marked by weight and an underline, not colour alone', () => {
    renderUi(<Tabs label="DRep sections" tabs={tabs} />);
    const tab = screen.getByRole('tab', { name: 'Profile' });
    expect(tab).toHaveClass(
      'data-selected:font-semibold',
      'data-selected:after:bg-action-primary',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
    // The bold copy reserves the selected width so the row never shifts.
    expect(tab.querySelector('[aria-hidden="true"]')).toHaveClass(
      'font-semibold',
    );
  });

  test('has no axe violations', async () => {
    const { container } = renderUi(<Tabs label="DRep sections" tabs={tabs} />);
    await expectNoAxeViolations(container);
  });
});
