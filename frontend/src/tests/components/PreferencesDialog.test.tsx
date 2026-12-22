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
import { expandPreferencesSetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import { closePreferences } from '@/components/preferences/dialogState';
import {
  getPreferencesSnapshot,
  resetPreferences,
  updatePreferences,
} from '@/lib/preferences/store';
import { defaultPreferences, PREFERENCES_KEY } from '@/lib/preferences/types';
import { externalConfig } from '@/lib/external/config';
import {
  clearRecentVisits,
  readRecentVisits,
  trackVisit,
} from '@/lib/recentVisits';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@/navigation', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
  usePathname: () => '/dreps/list',
  useRouter: () => ({ replace: navigate }),
}));
beforeEach(async () => {
  localStorage.clear();
  await settings.load();
  clearRecentVisits();
  resetPreferences();
  settings.set(expandPreferencesSetting, false);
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
async function openAll(available?: boolean) {
  const view = await open(available);
  await expandAll();
  return view;
}
async function expandAll() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  });
}
const row = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}`) });
const rows = () =>
  screen
    .getAllByRole('heading', { level: 4 })
    .map((heading) => within(heading).getByRole('button'));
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

test('lists every preference by section with its current value, collapsed, and has no save button or route', async () => {
  const { dialog } = await open();
  expect(
    within(dialog)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual([
    'Appearance',
    'Amounts and dates',
    'Links',
    'Voting Center',
    'Notifications',
    'This device',
  ]);
  for (const name of [
    'Theme System',
    'Language English',
    'Text size Standard',
    'Reduce motion Off',
    'Ada amounts Full',
    'Dates Date',
    'Time of day UTC',
    'ADA Handles On',
    'Block explorer Cardanoscan',
    'Governance action view 1694.io',
    'Open the AI drafting panel Off',
    'What goes where',
    'Remember pages you visit On',
    'Recently visited None',
  ])
    expect(within(dialog).getByRole('button', { name })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  expect(rows()).toHaveLength(14);
  expect(within(dialog).queryByRole('radiogroup')).toBeNull();
  expect(
    within(dialog).getByText(/nothing is sent to 1694.io/),
  ).toBeInTheDocument();
  expect(
    within(dialog).queryByRole('button', { name: /^Save$/ }),
  ).not.toBeInTheDocument();
  expect(window.location.href).toMatch(/\/en\/dreps\/list\?search=ada#votes$/);
  await expectNoAxeViolations(dialog);
});

test('Expand all opens every row, single rows still close, and Collapse all closes the rest', async () => {
  const { dialog } = await openAll();
  expect(within(dialog).getAllByRole('radiogroup')).toHaveLength(7);
  expect(within(dialog).getAllByRole('switch')).toHaveLength(4);
  expect(within(dialog).getAllByText(/^Example:/)).toHaveLength(4);
  await expectNoAxeViolations(dialog);
  await act(async () => {
    fireEvent.click(row('Theme'));
  });
  expect(row('Theme')).toHaveAttribute('aria-expanded', 'false');
  expect(row('Dates')).toHaveAttribute('aria-expanded', 'true');
  await expandAll();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  });
  for (const button of rows())
    expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('Expand all is remembered the next time Preferences opens', async () => {
  const { opener } = await openAll();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(opener);
  await screen.findByRole('dialog');
  for (const button of rows())
    expect(button).toHaveAttribute('aria-expanded', 'true');
});

test('search finds a row by name, section, help or choice, and says when nothing matches', async () => {
  await open();
  const search = screen.getByRole('searchbox', { name: 'Search preferences' });
  const find = (value: string) => {
    fireEvent.change(search, { target: { value } });
    return screen
      .queryAllByRole('heading', { level: 4 })
      .map((heading) => heading.querySelector('span')?.textContent);
  };
  expect(find('  EXPLORER ')).toEqual(['Block explorer']);
  expect(find('dark')).toEqual(['Theme']);
  expect(find('deutsch')).toEqual(['Language']);
  expect(find('browser zoom')).toEqual(['Text size']);
  expect(find('voting center')).toEqual(['Open the AI drafting panel']);
  expect(find('zzz')).toEqual([]);
  expect(screen.getByText(messages.preferences.noMatch)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Expand all' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(rows()).toHaveLength(14);
});

test('search follows the page language, not the device language', async () => {
  const lower = String.prototype.toLocaleLowerCase;
  vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (
    this: string,
    locale,
  ) {
    return lower.call(this, locale ?? 'tr');
  });
  await open();
  fireEvent.change(
    screen.getByRole('searchbox', { name: 'Search preferences' }),
    { target: { value: 'LINKS' } },
  );
  expect(rows()).toHaveLength(2);
});

test('Changed lists only changed rows, and a row returned to its default stays with the focus', async () => {
  updatePreferences({ dates: 'relative' });
  await open();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Changed (1)' }));
  });
  expect(rows()).toEqual([row('Dates')]);
  await act(async () => {
    fireEvent.click(row('Dates'));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Back to default' }));
  });
  expect(getPreferencesSnapshot().preferences.dates).toBe('date');
  expect(row('Dates Date')).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Back to default' })).toBeNull();
  const filter = screen.getByRole('button', { name: 'Changed (0)' });
  await act(async () => {
    fireEvent.click(filter);
  });
  await act(async () => {
    fireEvent.click(filter);
  });
  expect(screen.getByText(messages.preferences.nothingChanged)).toBeVisible();
});

test('switches save the text and motion, AI panel and visited page choices', async () => {
  trackVisit({ kind: 'drep', href: '/dreps/ada', title: 'Ada' });
  await openAll();
  expect(row('Recently visited 1 page')).toBeVisible();
  await choose('Text size', 'Largest');
  for (const name of [
    'Reduce motion',
    'Open the AI drafting panel',
    'Remember pages you visit',
  ])
    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name }));
    });
  expect(getPreferencesSnapshot().preferences).toMatchObject({
    textSize: 'largest',
    reduceMotion: 'on',
    aiPanel: 'on',
    recentVisits: 'off',
  });
  // Pages already remembered can still be cleared while the list is off.
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Clear list' }));
  });
  expect(row('Recently visited None')).toBeVisible();
  expect(readRecentVisits()).toEqual([]);
});

test('Notification settings opens its page and closes Preferences', async () => {
  await openAll();
  const link = screen.getByRole('link', { name: 'Notification settings' });
  expect(link).toHaveAttribute('href', '/notifications/settings');
  fireEvent.click(link);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('with ADA Handles switched off for the site, the ADA Handles row is not offered', async () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
  await open();
  expect(screen.queryByRole('button', { name: /^ADA Handles/ })).toBeNull();
  expect(rows()).toHaveLength(13);
});

test('choices save immediately, have a check, announce once per interaction and retain focus; keyboard arrows select', async () => {
  await openAll();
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
    await openAll(available);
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
  },
);

test('availability follows the shared governance-page signal when no override is given', async () => {
  const configured = externalConfig.internalPageAvailable;
  externalConfig.internalPageAvailable = true;
  try {
    await openAll();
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
  const { dialog } = await openAll();
  const handles = screen.getByRole('switch', { name: 'ADA Handles' });
  expect(handles).toBeChecked();
  expect(within(dialog).getByText('$hopper')).toBeVisible();
  await act(async () => {
    fireEvent.click(handles);
  });
  expect(handles).not.toBeChecked();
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
  const { opener } = await openAll();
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
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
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
  await openAll();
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
  const { opener } = await openAll();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(opener).toHaveFocus();
  expect(navigate).not.toHaveBeenCalled();
});

test('language preserves same path/query/fragment and the open dialog survives a locale layout remount', async () => {
  const { unmount } = await openAll();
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
  await openAll();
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
  await openAll();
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
  (choice) => !['utc', 'on', 'off'].includes(choice),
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
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: p.expandAll }),
      );
    });
    expect(
      within(dialog).getByRole('button', {
        name: `${p.reduceMotion} ${p.choices.off}`,
      }),
    ).toBeInTheDocument();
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
  await openAll();
  for (const [label, value] of [
    ['1694.io', '1694'],
    ['GovTool', 'govtool'],
    ['AdaStat', 'adastat'],
  ] as const) {
    await choose('Governance action view', label);
    expect(
      screen.getAllByText(messages.preferences.governanceAvailable[value]),
    ).not.toHaveLength(0);
    expect(
      screen.queryByText(messages.preferences.governanceUnavailable),
    ).toBeNull();
  }
});
