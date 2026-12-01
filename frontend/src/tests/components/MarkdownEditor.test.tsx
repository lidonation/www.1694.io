import { test, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { NextIntlClientProvider } from 'next-intl';
import MarkdownEditor from '@/components/atoms/MarkdownEditor';

vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { isConnected: true } }),
}));
vi.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false }),
}));
vi.mock('@/services/axiosInstance', () => ({
  __esModule: true,
  default: { get: vi.fn(), post: vi.fn() },
}));

function EditorHarness() {
  const form = useForm({ defaultValues: { note: '' } });
  return (
    <MarkdownEditor
      control={form.control}
      errors={form.formState.errors}
      name="note"
    />
  );
}

function renderEditor() {
  return render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ui: { opensInNewTab: 'opens in a new tab' } }}
    >
      <EditorHarness />
    </NextIntlClientProvider>,
  );
}

test('live note formatting, preview and attachment links do not depend on a removed editor stack', async () => {
  renderEditor();
  const textarea = screen.getByPlaceholderText('Write your note here...');
  fireEvent.click(screen.getByAltText('Bold img'));
  expect(textarea).toHaveValue('**Bold Text**');
  fireEvent.click(screen.getByText('Preview'));
  expect(screen.getByText('Bold Text').tagName).toBe('STRONG');
  fireEvent.click(screen.getByText('Write'));
  fireEvent.click(screen.getByText('Add Attachment'));
  fireEvent.click(screen.getByText('Add link'));
  fireEvent.change(
    screen.getByPlaceholderText('Paste or type URL title here'),
    { target: { value: 'Reference' } },
  );
  fireEvent.change(screen.getByPlaceholderText('Paste or type URL here'), {
    target: { value: 'https://example.test/reference' },
  });
  fireEvent.click(screen.getByText('Add Link'));
  await waitFor(() =>
    expect(screen.getByPlaceholderText('Write your note here...')).toHaveValue(
      '**Bold Text**[Reference](https://example.test/reference)',
    ),
  );
});

test('Preview uses the same ranked headings and literal fallbacks without changing the draft', () => {
  renderEditor();
  const source =
    '## Decision\n\n#### Context\n\n<b>raw</b>\n\n![chart](https://images.example.test/chart.png)';
  fireEvent.change(screen.getByPlaceholderText('Write your note here...'), {
    target: { value: source },
  });
  fireEvent.click(screen.getByText('Preview'));
  expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(
    'Decision',
  );
  expect(screen.getByRole('heading', { level: 5 })).toHaveTextContent(
    'Context',
  );
  expect(screen.getByText('<b>raw</b>')).toBeInTheDocument();
  expect(
    screen.getByText('![chart](https://images.example.test/chart.png)'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'chart' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Write'));
  expect(screen.getByPlaceholderText('Write your note here...')).toHaveValue(
    source,
  );
});
