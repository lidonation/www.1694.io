import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CipMarkdown } from '@/components/learn/CipMarkdown';

it('names read-only source task checkboxes from their own item, not nested tasks', () => {
  render(
    <CipMarkdown
      commit={'a'.repeat(40)}
      markdown={
        '- [x] Adopt **CIP-1694**\n  - [ ] Publish the *report*\n- [ ] Review [the changes](https://example.org)\n'
      }
    />,
  );
  const adopted = screen.getByRole('checkbox', { name: 'Adopt CIP-1694' });
  expect(adopted).toBeDisabled();
  expect(adopted).toBeChecked();
  const report = screen.getByRole('checkbox', { name: 'Publish the report' });
  expect(report).toBeDisabled();
  expect(report).not.toBeChecked();
  expect(
    screen.getByRole('checkbox', { name: 'Review the changes' }),
  ).toBeDisabled();
});
