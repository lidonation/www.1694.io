import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { PreferencesDialog } from '@/components/preferences/PreferencesDialog';
import { PreferencesEntry } from '@/components/preferences/PreferencesEntry';
import { closePreferences } from '@/components/preferences/dialogState';
import {
  getPreferencesSnapshot,
  updatePreferences,
} from '@/lib/preferences/store';
import { defaultPreferences, PREFERENCES_KEY } from '@/lib/preferences/types';
import { externalConfig } from '@/lib/external/config';
import { externalUrl } from '@/lib/external/urls';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@/navigation', () => ({
  usePathname: () => '/dreps/list',
  useRouter: () => ({ replace: navigate }),
}));
beforeEach(() => {
  localStorage.clear();
  closePreferences();
  navigate.mockClear();
  window.history.replaceState(null, '', '/en/dreps/list?search=ada#votes');
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  closePreferences();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
async function open(available?: boolean) {
  const view = renderUi(
    <>
      <PreferencesEntry mobile />
      <PreferencesDialog governanceActionsAvailable={available} />
    </>,
  );
  const opener = screen.getByRole('button', { name: 'Preferences' });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Preferences' });
  return { ...view, dialog, opener };
}
async function choose(group: string, choice: string) {
  const radio = within(
    screen.getByRole('radiogroup', { name: group }),
  ).getByRole('radio', { name: choice });
  await act(async () => {
    radio.focus();
    fireEvent.click(radio);
  });
  return radio;
}

test('eight ordered groups, privacy, labelled chips and examples; no save button or route', async () => {
  const { dialog } = await open();
  expect(
    within(dialog)
      .getAllByRole('radiogroup')
      .map(
        (x) =>
          x.getAttribute('aria-labelledby') &&
          document.getElementById(x.getAttribute('aria-labelledby')!)
            ?.textContent,
      ),
  ).toEqual([
    'Block explorer',
    'Governance action view',
    'Theme',
    'Ada amounts',
    'Dates',
    'Time of day',
    'ADA Handles',
  ]);
  expect(
    within(dialog).getByRole('combobox', { name: 'Language' }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(/nothing is sent to 1694.io/),
  ).toBeInTheDocument();
  expect(
    within(dialog).queryByRole('button', { name: /^Save$/ }),
  ).not.toBeInTheDocument();
  expect(window.location.href).toMatch(/\/en\/dreps\/list\?search=ada#votes$/);
  expect(within(dialog).getAllByText(/^Example:/)).toHaveLength(4);
  await expectNoAxeViolations(dialog);
});

test('with ADA Handles switched off for the site, the ADA Handles group is not offered', async () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
  const { dialog } = await open();
  expect(
    within(dialog).queryByRole('radiogroup', { name: 'ADA Handles' }),
  ).toBeNull();
  expect(within(dialog).getAllByRole('radiogroup')).toHaveLength(6);
});

test('choices save immediately, have a check, announce once per interaction and retain focus; keyboard arrows select', async () => {
  await open();
  const radio = await choose('Block explorer', 'Cexplorer');
  expect(getPreferencesSnapshot().preferences.explorer).toBe('cexplorer');
  expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).explorer).toBe(
    'cexplorer',
  );
  expect(radio).toHaveAttribute('aria-checked', 'true');
  expect(radio.querySelector('svg')).toBeInTheDocument();
  expect(radio).toHaveFocus();
  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('Saved on this device');
  const revision = screen.getByRole('status').firstElementChild;
  await choose('Ada amounts', 'Short');
  expect(screen.getByRole('status').firstElementChild).not.toBe(revision);
  const theme = await choose('Theme', 'Light');
  await act(async () => {
    fireEvent.keyDown(theme, { key: 'ArrowRight' });
  });
  expect(getPreferencesSnapshot().preferences.theme).toBe('dark');
});

test.each([false, true])(
  'governance choices save independently and descriptions track availability=%s',
  async (available) => {
    await open(available);
    const group = screen.getByRole('radiogroup', {
      name: 'Governance action view',
    });
    for (const [label, value] of [
      ['GovTool', 'govtool'],
      ['AdaStat', 'adastat'],
      ['1694.io', '1694'],
    ]) {
      await choose('Governance action view', label);
      expect(getPreferencesSnapshot().preferences).toMatchObject({
        explorer: 'cardanoscan',
        governanceActionView: value,
      });
      const description = document.getElementById(
        group.getAttribute('aria-describedby')!,
      )!;
      expect(
        description.textContent?.includes(
          'Until the 1694.io action page is available',
        ),
      ).toBe(!available);
      if (available) expect(description).toHaveTextContent(/Action links/);
    }
    const govTool = screen.getByRole('link', { name: /Open GovTool/ });
    expect(govTool).toHaveAttribute('target', '_blank');
    expect(govTool).toHaveAttribute('href', externalUrl('govtoolHome'));
  },
);

test('availability follows the shared governance-page signal when no override is given', async () => {
  const configured = externalConfig.internalPageAvailable;
  externalConfig.internalPageAvailable = true;
  try {
    await open();
    const group = screen.getByRole('radiogroup', {
      name: 'Governance action view',
    });
    expect(
      document.getElementById(group.getAttribute('aria-describedby')!),
    ).toHaveTextContent('Action links open the action’s page on 1694.io.');
  } finally {
    externalConfig.internalPageAvailable = configured;
  }
});

test('Handle Hide saves immediately and reset and Undo update the example', async () => {
  const { dialog } = await open();
  expect(within(dialog).getByRole('radio', { name: 'Show' })).toBeChecked();
  expect(within(dialog).getByText('$hopper')).toBeVisible();
  expect(await choose('ADA Handles', 'Hide')).toBeChecked();
  expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toMatchObject({
    v: 1,
    adaHandles: 'hide',
  });
  expect(within(dialog).queryByText('$hopper')).not.toBeInTheDocument();
  expect(within(dialog).getByText(/stake1u8k4…q2m7/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
  expect(within(dialog).getByText('$hopper')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(within(dialog).queryByText('$hopper')).not.toBeInTheDocument();
});

test('reset restores defaults, removes storage and Undo restores all values; Undo ends on close', async () => {
  const { opener } = await open();
  act(() => {
    updatePreferences({
      explorer: 'adastat',
      governanceActionView: 'govtool',
      theme: 'dark',
      language: 'en',
      adaAmounts: 'short',
      dates: 'relative',
      timeOfDay: 'local',
    });
  });
  const previous = { ...getPreferencesSnapshot().preferences };
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
  expect(getPreferencesSnapshot().preferences).toEqual(
    defaultPreferences('en'),
  );
  expect(localStorage.getItem(PREFERENCES_KEY)).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Reset to defaults · saved on this device',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(getPreferencesSnapshot().preferences).toEqual(previous);
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(opener).toHaveFocus();
  fireEvent.click(opener);
  expect(
    screen.queryByRole('button', { name: 'Undo' }),
  ).not.toBeInTheDocument();
});

test('storage failure explains lifetime, keeps the selected choice and Retry recovers', async () => {
  await open();
  const write = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
  await choose('Governance action view', 'AdaStat');
  expect(getPreferencesSnapshot().preferences.governanceActionView).toBe(
    'adastat',
  );
  expect(screen.getByRole('alert')).toHaveTextContent('storage is full');
  expect(screen.getByRole('alert')).toHaveTextContent('until you close it');
  expect(screen.getByRole('status')).not.toHaveTextContent(
    'Saved on this device',
  );
  write.mockRestore();
  const retry = screen.getByRole('button', { name: 'Try again' });
  fireEvent.click(retry);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).governanceActionView,
  ).toBe('adastat');
  expect(screen.getByRole('status')).toHaveTextContent('Saved on this device');
});

test('Escape closes without navigation and returns focus', async () => {
  const { opener } = await open();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(opener).toHaveFocus();
  expect(navigate).not.toHaveBeenCalled();
});

test('language preserves same path/query/fragment and the open dialog survives a locale layout remount', async () => {
  const { unmount } = await open();
  fireEvent.click(screen.getByRole('combobox', { name: 'Language' }));
  await act(async () => {
    fireEvent.click(await screen.findByRole('option', { name: 'Kiswahili' }));
  });
  expect(navigate).toHaveBeenLastCalledWith('/dreps/list?search=ada#votes', {
    locale: 'sw',
  });
  expect(getPreferencesSnapshot().preferences.language).toBe('sw');
  unmount();
  renderUi(<PreferencesDialog />);
  expect(
    await screen.findByRole('dialog', { name: 'Preferences' }),
  ).toBeInTheDocument();
});

test('Undo restores an explicit URL locale even when the saved language had another default', async () => {
  window.history.replaceState(null, '', '/de/dreps/list?search=ada#votes');
  const view = renderUi(
    <>
      <PreferencesEntry mobile />
      <PreferencesDialog />
    </>,
  );
  view.unmount();
  const de = renderUi(
    <NextIntlClientProvider locale="de" messages={messages}>
      <PreferencesEntry mobile />
      <PreferencesDialog />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  await screen.findByRole('dialog');
  expect(getPreferencesSnapshot().preferences.language).toBe('en');
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
  expect(navigate).toHaveBeenLastCalledWith('/dreps/list?search=ada#votes', {
    locale: 'en',
  });
  de.unmount();
  renderUi(<PreferencesDialog />);
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(getPreferencesSnapshot().preferences.language).toBe('en');
  expect(navigate).toHaveBeenLastCalledWith('/dreps/list?search=ada#votes', {
    locale: 'de',
  });
});

test('failed Reset removal retains defaults and Undo while Retry recovers the removal', async () => {
  await open();
  await choose('Governance action view', 'GovTool');
  const remove = vi
    .spyOn(Storage.prototype, 'removeItem')
    .mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
  expect(getPreferencesSnapshot().preferences).toEqual(
    defaultPreferences('en'),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('until you close it');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  remove.mockRestore();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(localStorage.getItem(PREFERENCES_KEY)).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Reset to defaults · saved on this device',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(getPreferencesSnapshot().preferences.governanceActionView).toBe(
    'govtool',
  );
});

test('Reset Undo remains available through further changes until the dialog closes', async () => {
  await open();
  await choose('Block explorer', 'Cexplorer');
  fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
  await choose('Governance action view', 'GovTool');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(getPreferencesSnapshot().preferences).toMatchObject({
    explorer: 'cexplorer',
    governanceActionView: '1694',
  });
  expect(
    screen.queryByRole('button', { name: 'Undo' }),
  ).not.toBeInTheDocument();
});

// The catalog guards in messages.test.tsx reject English copies; this checks the rendered dialog.
const draftedChoices = Object.keys(messages.preferences.choices).filter(
  (choice) => choice !== 'utc',
) as (keyof typeof messages.preferences.choices)[];

test.each(['de', 'ja'] as const)(
  '%s Preferences renders translated title, chips and saved feedback',
  async (locale) => {
    const catalog = (await import(`../../../messages/${locale}.json`)).default;
    const p = catalog.preferences;
    renderUi(
      <NextIntlClientProvider locale={locale} messages={catalog}>
        <PreferencesEntry mobile />
        <PreferencesDialog />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: p.title }));
    const dialog = await screen.findByRole('dialog', { name: p.title });
    const theme = within(dialog).getByRole('radiogroup', { name: p.theme });
    await act(async () => {
      fireEvent.click(
        within(theme).getByRole('radio', { name: p.choices.dark }),
      );
    });
    expect(within(dialog).getByRole('status')).toHaveTextContent(p.saved);
    expect(
      within(dialog).queryByText(messages.preferences.saved),
    ).not.toBeInTheDocument();
    for (const choice of draftedChoices)
      expect(
        within(dialog).getByRole('radio', { name: p.choices[choice] }),
      ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('radio', { name: 'UTC' }),
    ).toBeInTheDocument();
  },
);

test('live default uses exact sentences for every saved choice, never the temporary fallback', async () => {
  expect(externalConfig.internalPageAvailable).toBe(true);
  await open();
  for (const [label, value] of [
    ['1694.io', '1694'],
    ['GovTool', 'govtool'],
    ['AdaStat', 'adastat'],
  ] as const) {
    await choose('Governance action view', label);
    expect(
      screen.getByText(messages.preferences.governanceAvailable[value]),
    ).toBeVisible();
    expect(
      screen.queryByText(messages.preferences.governanceUnavailable),
    ).toBeNull();
  }
});
