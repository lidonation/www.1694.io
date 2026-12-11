import {
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import ProfileUploadCard from '@/components/atoms/ProfileUploadCard';
import { profileRequestMessage } from '@/services/profileRequestMessage';
const mocks = vi.hoisted(() => ({ validate: vi.fn(), alert: vi.fn() }));
vi.mock('@/lib/profileLimits', () => ({
  validateProfileImage: mocks.validate,
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: mocks.alert }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.validate.mockResolvedValue(undefined);
});
const mount = () => {
  const setValue = vi.fn();
  const result = render(
    <ProfileUploadCard
      control={{}}
      registerUrl={() => ({
        ref: () => {},
        name: 'profileUrl',
        onChange: () => {},
      })}
      setProfileUrl={setValue}
    />,
  );
  return {
    ...result,
    setValue,
    input: result.container.querySelector(
      'input[type=file]',
    ) as HTMLInputElement,
  };
};
it('offers only JPG/PNG and sets a selected file only after policy validation', async () => {
  const { input, setValue } = mount();
  expect(input.accept).toBe('image/jpeg,image/png');
  const file = new File(['png'], 'a.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() =>
    expect(setValue).toHaveBeenCalledWith('profileUrl', file),
  );
  mocks.validate.mockRejectedValueOnce(new Error('Image is too large'));
  const bad = new File(['bad'], 'a.svg', { type: 'image/svg+xml' });
  fireEvent.change(input, { target: { files: [bad] } });
  await waitFor(() =>
    expect(mocks.alert).toHaveBeenCalledWith('Image is too large'),
  );
  expect(setValue).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled();
});
it('does not let an older pending selection replace a newer one', async () => {
  let acceptFirst: () => void;
  mocks.validate.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      acceptFirst = resolve;
    }),
  );
  const { input, setValue } = mount();
  const first = new File(['a'], 'a.png', { type: 'image/png' });
  const second = new File(['b'], 'b.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [first] } });
  fireEvent.change(input, { target: { files: [second] } });
  await waitFor(() =>
    expect(setValue).toHaveBeenCalledWith('profileUrl', second),
  );
  await act(async () => acceptFirst());
  expect(setValue).toHaveBeenCalledTimes(1);
});
it('exposes field-level validation errors but not unrelated server error details', () => {
  const error = (status: number) => ({
    isAxiosError: true,
    response: {
      status,
      data: { message: 'metadata.body.givenName: too long' },
    },
  });
  for (const status of [400, 413])
    expect(profileRequestMessage(error(status), 'fallback')).toContain(
      'givenName',
    );
  expect(profileRequestMessage(error(500), 'fallback')).toBe('fallback');
});

it('clears the native picker so the same rejected file can trigger another change', async () => {
  mocks.validate.mockRejectedValueOnce(
    new Error('Cannot load profile limits. Please try again.'),
  );
  const { input, setValue } = mount();
  // Browsers suppress change when the native picker still holds the same file.
  Object.defineProperty(input, 'value', {
    writable: true,
    value: 'C:\\fakepath\\a.png',
  });
  const file = new File(['png'], 'a.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(mocks.alert).toHaveBeenCalledOnce());
  expect(input.value).toBe('');
  expect(setValue).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() =>
    expect(setValue).toHaveBeenCalledWith('profileUrl', file),
  );
});
