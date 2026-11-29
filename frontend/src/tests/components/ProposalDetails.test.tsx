import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import ProposalDetails from '@/components/proposals/ProposalDetails';
import { renderUi } from './ui/helpers';

vi.mock('@/components/atoms/MarkdownParser', () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
}));
test('unknown preferred-currency amounts stay unknown; ada uses the shared exact presenter', () => {
  renderUi(
    <ProposalDetails
      proposal={{
        attributes: {
          bd_costing: {
            data: {
              attributes: {
                ada_amount: '1234567.123456',
                amount_in_preferred_currency: null,
              },
            },
          },
        },
      }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Read more' }));
  expect(
    screen.getByRole('img', { name: '₳\u00a01,234,567.123456' }),
  ).toBeInTheDocument();
  const preferred = screen.getByText(
    'Amount in preferred currency',
  ).parentElement!;
  expect(within(preferred).getByText('Unknown')).toBeInTheDocument();
  expect(preferred).not.toHaveTextContent('0');
});
