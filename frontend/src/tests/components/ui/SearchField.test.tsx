import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { SearchField } from '@/components/ui/SearchField';
import { expectNoAxeViolations, renderUi } from './helpers';

const props = {
  label: 'Search DReps',
  placeholder: 'Search by name or DRep ID',
};

describe('SearchField', () => {
  test('is a named search box whose placeholder says what can be searched', () => {
    renderUi(<SearchField {...props} />);
    const input = screen.getByRole('searchbox', { name: 'Search DReps' });
    expect(input).toHaveAttribute('placeholder', 'Search by name or DRep ID');
    expect(input).toHaveAttribute('type', 'search');
  });

  test('is a 40 px pill with the search icon and the focus ring', () => {
    const { container } = renderUi(<SearchField {...props} />);
    const input = screen.getByRole('searchbox');
    expect(input).toHaveClass(
      'h-10',
      'rounded-pill',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
    expect(input).not.toHaveClass('rounded-medium', 'px-3');
    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  test('typing reports the query and Enter submits its form', () => {
    const onValueChange = vi.fn();
    const onSubmit = vi.fn((event) => event.preventDefault());
    renderUi(
      <form onSubmit={onSubmit}>
        <SearchField {...props} name="q" onValueChange={onValueChange} />
      </form>,
    );
    const input = screen.getByRole('searchbox');
    fireEvent.input(input, { target: { value: 'Ada' } });
    expect(onValueChange).toHaveBeenCalledWith('Ada', expect.anything());
    fireEvent.submit(input);
    expect(onSubmit).toHaveBeenCalled();
  });

  test('disabled is not focusable', () => {
    renderUi(<SearchField {...props} disabled />);
    const input = screen.getByRole('searchbox');
    expect(input).toBeDisabled();
    input.focus();
    expect(input).not.toHaveFocus();
  });

  test.each([
    ['default', {}],
    ['focus preview', { 'data-preview': 'focus' as const }],
    ['filled', { defaultValue: 'Ada' }],
    ['disabled', { disabled: true }],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderUi(<SearchField {...props} {...extra} />);
    await expectNoAxeViolations(container);
  });
});
