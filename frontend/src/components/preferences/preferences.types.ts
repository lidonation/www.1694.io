import type { ReactNode } from 'react';
import type { Locale } from '@/constants/locales';
import type { Preferences } from '@/lib/preferences/types';

export interface PreferencesEntryProps {
  mobile?: boolean;
}

export interface PreferencesDialogProps {
  governanceActionsAvailable?: boolean;
}

export interface PreferencesDialogState {
  readonly open: boolean;
  readonly mobile: boolean;
  readonly opener: HTMLElement | null;
  readonly undo: Readonly<Preferences> | null;
  readonly undoLocale: Locale | null;
  readonly announcement: 'saved' | 'reset' | null;
  readonly revision: number;
}

export interface PreferenceRow {
  id: string;
  label: string;
  help?: string;
  value?: string;
  /** Words that find this row besides its label and help. */
  keywords?: string[];
  example?: ReactNode;
  /** Present while the preference differs from its default. */
  onDefault?: () => void;
  control: (descriptionId: string | undefined) => ReactNode;
}

export interface PreferenceSection {
  id: string;
  title: string;
  rows: PreferenceRow[];
}
