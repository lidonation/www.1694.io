import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import {
  ActionPageNavigation,
  ActionPageLinkPending,
} from '@/components/governance/ActionPageNavigation';
import { renderUi } from './ui/helpers';
const link = vi.hoisted(() => ({ pending: false }));
vi.mock('next/link', async (original) => ({
  ...(await original<object>()),
  useLinkStatus: () => link,
}));
function Content() {
  return (
    <ActionPageNavigation>
      <h1>Original page</h1>
      <ActionPageLinkPending />
    </ActionPageNavigation>
  );
}
test('client link pending shows action skeletons without unmounting old content, then restores it', () => {
  const { rerender, container } = renderUi(<Content />);
  expect(screen.getByRole('heading', { name: 'Original page' })).toBeVisible();
  link.pending = true;
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Content />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading the governance action…',
  );
  expect(container.querySelector('[data-action-page-content]')).toHaveAttribute(
    'hidden',
  );
  expect(container.querySelector('h1')).toHaveTextContent('Original page');
  link.pending = false;
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Content />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Original page' })).toBeVisible();
  expect(screen.queryByText('Loading the governance action…')).toBeNull();
});
