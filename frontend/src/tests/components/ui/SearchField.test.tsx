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
    expect(input).not.toHaveClass('rounded-medium', 'px-space-3');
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

describe('SearchField clear button', () => {
  test('appears only with a query and a clear handler', () => {
    const empty = renderUi(
      <SearchField
        {...props}
        value=""
        onChange={() => {}}
        onClear={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(screen.getByRole('searchbox')).toHaveClass(
      '[&::-webkit-search-cancel-button]:hidden',
    );
    empty.unmount();
    renderUi(<SearchField {...props} value="ada" onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(screen.getByRole('searchbox')).not.toHaveClass(
      '[&::-webkit-search-cancel-button]:hidden',
    );
  });

  test('clears and hands focus back to the field', async () => {
    const onClear = vi.fn();
    const { container } = renderUi(
      <SearchField
        {...props}
        value="ada"
        onChange={() => {}}
        onClear={onClear}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('searchbox')).toHaveFocus();
    await expectNoAxeViolations(container);
  });
});

test('visible labels and the unlabeled layout both retain a full-width input wrapper', () => {
  const { unmount } = renderUi(<SearchField label="Name" placeholder="Name" />);
  expect(screen.getByRole('searchbox').parentElement).toHaveClass(
    'w-full',
    'min-w-0',
  );
  unmount();
  renderUi(<SearchField label="Name" placeholder="Name" labelVisible />);
  expect(screen.getByText('Name', { selector: 'label' })).not.toHaveClass(
    'sr-only',
  );
});
