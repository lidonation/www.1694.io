import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import MarkdownEditor from '@/components/atoms/MarkdownEditor';

jest.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { isConnected: true } }),
}));
jest.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false }),
}));
jest.mock('@/services/axiosInstance', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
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

test('live note formatting, preview and attachment links do not depend on a removed editor stack', async () => {
  render(<EditorHarness />);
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
