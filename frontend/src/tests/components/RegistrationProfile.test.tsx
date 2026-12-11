import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { RegistrationProfile } from '@/components/dreps/RegistrationProfile';
import { renderUi } from './ui/helpers';

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: {
      nameCharacters: 80,
      statementCharacters: 1000,
      linkLabelCharacters: 80,
      linksPerKind: 7,
      linkUrlCharacters: 2048,
      emailCharacters: 254,
      bioCharacters: 1000,
      imageBytes: 5000000,
      imageMimeTypes: ['image/png'],
      metadataBytes: 65536,
      anchorUrlBytes: 128,
      characterCounting: 'utf16',
      urlSchemes: ['https:', 'ipfs:'],
    },
  }),
}));

test('marks invalid fields and focuses the validation summary without publishing', async () => {
  const publish = vi.fn();
  renderUi(<RegistrationProfile onContinue={publish} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Publish profile and review' }),
  );
  const error = await screen.findByRole('alert');
  await waitFor(() => expect(error).toHaveFocus());
  expect(
    screen.getByRole('textbox', { name: 'Name (required)' }),
  ).toHaveAttribute('aria-invalid', 'true');
  expect(publish).not.toHaveBeenCalled();
});

test('clears stale errors on input and publishes the validated CIP-119 profile', async () => {
  const publish = vi.fn();
  renderUi(<RegistrationProfile onContinue={publish} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Publish profile and review' }),
  );
  expect(await screen.findByRole('alert')).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: 'Name (required)' }), {
    target: { value: 'My name' },
  });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Publish profile and review' }),
  );
  expect(JSON.parse(publish.mock.calls[0][0]).body.givenName).toBe('My name');
});
