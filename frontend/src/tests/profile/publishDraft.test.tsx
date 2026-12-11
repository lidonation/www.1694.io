import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import messages from '../../../messages/en.json';
import { ProfileHosting } from '@/lib/profileHosting';
import { ProfileHostingView } from '@/components/profile/ProfileHostingView';

function setup(image?: Blob) {
  const deps = {
    current: () => true,
    build: vi.fn(async (values) => ({ body: values, authors: [] })),
    image: vi.fn(async () => ({
      '@type': 'ImageObject' as const,
      contentUrl: 'https://host.test/picture',
      sha256: 'abc',
    })),
    upload: vi.fn(async () => 'https://host.test/metadata'),
    check: vi.fn(async () => ({ valid: true })),
  };
  const flow = new ProfileHosting(
    {
      values: { givenName: 'Ada', objectives: 'Decentralise' },
      image,
      baseHash: null,
      savedAt: 1,
    },
    deps,
  );
  const onContinue = vi.fn();
  const mount = (props = {}) =>
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <ProfileHostingView
          flow={flow}
          drepId="drep1example"
          network={0}
          networkName="Preview"
          storageKey="test-scope"
          newPicture={!!image}
          onContinue={onContinue}
          {...props}
        />
      </NextIntlClientProvider>,
    );
  return { deps, flow, mount, onContinue };
}
beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
});
const chooseSelf = () =>
  fireEvent.click(screen.getByRole('radio', { name: 'Use my own URL' }));
test('both choices disclose the new image before requests; failed image offers no file', async () => {
  const { deps, mount } = setup(new Blob(['image']));
  deps.image.mockRejectedValueOnce(new Error('failed'));
  mount();
  expect(screen.getByText(messages.profileHosting.pictureNotice)).toBeVisible();
  expect(deps.image).not.toHaveBeenCalled();
  chooseSelf();
  expect(screen.getByText(messages.profileHosting.pictureNotice)).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Download metadata' }),
  ).toBeDisabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Prepare metadata file' }),
  );
  expect(
    await screen.findByText(messages.profileHosting.states['image-error']),
  ).toBeVisible();
  expect(deps.build).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Download metadata' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Download metadata' }),
    ).toBeEnabled(),
  );
  expect(deps.build).toHaveBeenCalledWith(
    expect.objectContaining({
      image: expect.objectContaining({
        contentUrl: 'https://host.test/picture',
        sha256: 'abc',
      }),
    }),
    undefined,
  );
});
test('unchanged picture has no notice or upload; matching URL gates a complete signing handoff', async () => {
  const { deps, flow, mount, onContinue } = setup();
  mount();
  expect(screen.queryByText(messages.profileHosting.pictureNotice)).toBeNull();
  chooseSelf();
  fireEvent.click(
    screen.getByRole('button', { name: 'Prepare metadata file' }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Download metadata' }),
    ).toBeEnabled(),
  );
  expect(deps.image).not.toHaveBeenCalled();
  expect(deps.upload).not.toHaveBeenCalled();
  const next = screen.getByRole('button', { name: 'Continue to signing' });
  expect(next).toBeDisabled();
  fireEvent.input(screen.getByLabelText('Metadata URL'), {
    target: { value: 'https://public.test/m.jsonld' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check URL' }));
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  expect(onContinue).toHaveBeenCalledWith({
    ...flow.snapshot().file,
    url: 'https://public.test/m.jsonld',
    drepId: 'drep1example',
    network: 0,
  });
  fireEvent.input(screen.getByLabelText('Metadata URL'), {
    target: { value: 'https://public.test/changed' },
  });
  expect(next).toBeDisabled();
});
test('401 keeps the scoped URL for recovery but never enables signing', async () => {
  const { deps, mount } = setup();
  deps.check.mockRejectedValue({ response: { status: 401 } });
  mount();
  chooseSelf();
  fireEvent.click(
    screen.getByRole('button', { name: 'Prepare metadata file' }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Download metadata' }),
    ).toBeEnabled(),
  );
  fireEvent.input(screen.getByLabelText('Metadata URL'), {
    target: { value: 'https://public.test/m.jsonld' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check URL' }));
  expect(
    await screen.findByText(messages.profileHosting.states.session),
  ).toBeVisible();
  expect(screen.getByLabelText('Metadata URL')).toHaveValue(
    'https://public.test/m.jsonld',
  );
  expect(sessionStorage.getItem('test-scope')).toBe(
    'https://public.test/m.jsonld',
  );
  expect(
    screen.getByRole('button', { name: 'Continue to signing' }),
  ).toBeDisabled();
});
test('agent finds named controls and can edit the URL through the SDK callback', async () => {
  const agent = createAgent();
  const { mount } = setup();
  mount();
  chooseSelf();
  const entries = agent
    .snapshot()
    .filter((e) => !e.offPage && e.component !== 'more');
  for (const e of entries) expect(e.label).toBeTruthy();
  const result = await act(async () =>
    agent.act({
      steps: [
        {
          ref: 'Metadata URL',
          action: 'setValue',
          args: ['https://public.test/agent'],
        },
      ],
    }),
  );
  expect(result.ok).toBe(true);
  expect(screen.getByLabelText('Metadata URL')).toHaveValue(
    'https://public.test/agent',
  );
});

test('download uses the prepared file contents, not a new JSON formatting pass', async () => {
  const { flow, mount } = setup();
  mount();
  chooseSelf();
  fireEvent.click(
    screen.getByRole('button', { name: 'Prepare metadata file' }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Download metadata' }),
    ).toBeEnabled(),
  );
  let downloaded: Blob | undefined;
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn((blob: Blob) => {
        downloaded = blob;
        return 'blob:test';
      }),
      revokeObjectURL: vi.fn(),
    }),
  );
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Download metadata' }));
    expect(await downloaded!.text()).toBe(flow.snapshot().file!.text);
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('a recovered address is restored only for its matching scope and starts unvalidated', async () => {
  sessionStorage.setItem('test-scope', 'https://public.test/recovered');
  const { mount } = setup();
  mount();
  chooseSelf();
  expect(screen.getByLabelText('Metadata URL')).toHaveValue(
    'https://public.test/recovered',
  );
  expect(
    screen.getByRole('button', { name: 'Continue to signing' }),
  ).toBeDisabled();
});
