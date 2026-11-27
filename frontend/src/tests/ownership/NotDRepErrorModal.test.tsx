import { act, fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { NotDRepErrorModal } from '@/components/organisms/NotDRepErrorModal';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';

test('explains the network and publishing restriction; Continue and Cancel retain their callbacks', async () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  renderUi(
    <NotDRepErrorModal
      network="preview"
      govToolUrl="https://preview.gov.tools"
      onConfirm={onConfirm}
      onCancel={onCancel}
      onClose={vi.fn()}
    />,
  );
  await act(() => new Promise((r) => setTimeout(r, 30)));
  const dialog = screen.getByRole('dialog', {
    name: 'This wallet is not registered as a DRep',
  });
  expect(dialog).toHaveTextContent(/did not find one on Preview/);
  expect(dialog).toHaveTextContent(/cannot be published until.*registered/);
  const link = screen.getByRole('link', {
    name: /Register as a DRep on GovTool/,
  });
  expect(link).toHaveAttribute('href', 'https://preview.gov.tools');
  expect(link).toHaveAttribute('target', '_blank');
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onConfirm).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledOnce();
  await expectNoAxeViolations(dialog);
});
