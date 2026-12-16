import { fireEvent, screen, within } from '@testing-library/react';

export async function walkBatch(from: 'ballot' | 'fee' = 'ballot') {
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Review and sign' }),
  );
  if (from === 'ballot')
    fireEvent.click(await dialog.findByRole('button', { name: 'Continue' }));
  fireEvent.click(
    await dialog.findByRole('button', { name: '1694.io pays the fee' }),
  );
  fireEvent.click(await dialog.findByRole('button', { name: 'No donation' }));
  fireEvent.click(await dialog.findByRole('button', { name: 'Fixture' }));
}
