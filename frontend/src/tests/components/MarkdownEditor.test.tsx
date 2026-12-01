import { test, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { NextIntlClientProvider } from 'next-intl';
import MarkdownEditor from '@/components/atoms/MarkdownEditor';
import axiosInstance from '@/services/axiosInstance';
import {
  uploadPath,
  UPLOAD_DEFAULT_API_ORIGIN,
} from '../../../../backend/src/attachment/upload-contract';

vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: true, stakeKeyBech32: 'fixture-owner' },
  }),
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
      previewNoteUploads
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

test('a guarded upload previews only in the editor that received its receipt', async () => {
  const publicId = '2eb039fd-bef9-4ca4-8229-34fb621ce3d2';
  const url = uploadPath(publicId);
  const expected = new URL(url, UPLOAD_DEFAULT_API_ORIGIN).href;
  const secondId = 'dfa410db-baff-48a3-801f-47a399bdcfcd';
  const secondUrl = uploadPath(secondId);
  const secondExpected = new URL(secondUrl, UPLOAD_DEFAULT_API_ORIGIN).href;
  vi.mocked(axiosInstance.post)
    .mockResolvedValueOnce({
      data: {
        id: 1,
        publicId,
        url,
        mediaType: 'image/png',
        name: 'chart.png',
        sizeBytes: 32,
      },
    })
    .mockResolvedValueOnce({
      data: {
        id: 2,
        publicId: secondId,
        url: secondUrl,
        mediaType: 'image/png',
        name: 'map.png',
        sizeBytes: 32,
      },
    });
  const editor = renderEditor();
  fireEvent.click(screen.getByText('Add Attachment'));
  fireEvent.click(screen.getByText('Add file'));
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: {
      files: ['chart.png', 'map.png'].map(
        (name) => new File(['fixture'], name, { type: 'image/png' }),
      ),
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add File' }));
  const field = screen.getByPlaceholderText(
    'Write your note here...',
  ) as HTMLTextAreaElement;
  await waitFor(() => expect(field.value).toContain(secondExpected));
  const source = field.value;
  fireEvent.click(screen.getByText('Preview'));
  expect(
    screen
      .getAllByRole('img', { name: 'image' })
      .map((image) => image.getAttribute('src')),
  ).toEqual([expected, secondExpected]);

  editor.unmount();
  renderEditor();
  fireEvent.change(screen.getByPlaceholderText('Write your note here...'), {
    target: { value: source },
  });
  fireEvent.click(screen.getByText('Preview'));
  expect(screen.queryByRole('img', { name: 'image' })).not.toBeInTheDocument();
  expect(screen.getByText(`![image](${expected})`)).toBeInTheDocument();
  expect(screen.getByText(`![image](${secondExpected})`)).toBeInTheDocument();
});

test('an upload response without a guarded address inserts nothing', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValueOnce({
    data: {
      id: 3,
      publicId: 'not-a-uuid',
      url: '/attachments/chart.png',
      mediaType: 'image/png',
      name: 'chart.png',
      sizeBytes: 32,
    },
  });
  renderEditor();
  fireEvent.click(screen.getByText('Add Attachment'));
  fireEvent.click(screen.getByText('Add file'));
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: {
      files: [new File(['fixture'], 'chart.png', { type: 'image/png' })],
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add File' }));
  await waitFor(() => expect(axiosInstance.post).toHaveBeenCalledOnce());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.getByPlaceholderText('Write your note here...')).toHaveValue(
    '',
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
