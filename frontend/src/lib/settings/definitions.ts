import { z } from 'zod';
import type { DRepPopulationMode } from '@/components/analytics/drepAnalytics.types';
import { siteDisplaySchema, type SiteDisplay } from '@/lib/siteDisplay';
import type { QueueOrder } from '@/lib/votingCenter';
import type { Setting } from '@/lib/settings/service';

/** Settings the server publishes are kept under this prefix. */
const SERVER = 'server.';
export const ACCOUNT_SETTINGS = `${SERVER}account.`;

// How a person last chose to look at something.

export const chartViewSetting: Setting<'chart' | 'table'> = {
  key: 'view.charts',
  fallback: 'chart',
  schema: z.enum(['chart', 'table']),
};

export const constitutionViewSetting: Setting<'inline' | 'side'> = {
  key: 'view.constitutionComparison',
  fallback: 'inline',
  schema: z.enum(['inline', 'side']),
};

export const drepPopulationSetting: Setting<DRepPopulationMode> = {
  key: 'view.drepPopulation',
  fallback: 'active',
  schema: z.enum(['active', 'registered', 'retired']),
};

export const directoryFiguresSetting: Setting<boolean> = {
  key: 'view.directoryFiguresOpen',
  fallback: false,
  schema: z.boolean(),
};

export const editorViewSetting: Setting<'formatted' | 'markdown'> = {
  key: 'view.editor',
  fallback: 'formatted',
  schema: z.enum(['formatted', 'markdown']),
};

export const whoVotedViewSetting: Setting<'votes' | 'rationales'> = {
  key: 'view.whoVoted',
  fallback: 'votes',
  schema: z.enum(['votes', 'rationales']),
};

export const queueOrderSetting: Setting<QueueOrder> = {
  key: 'view.queueOrder',
  fallback: 'soonest',
  schema: z.enum(['soonest', 'newest', 'signals']),
};

export const roleQueueOrderSetting: Setting<'soonest' | 'latest'> = {
  key: 'view.roleQueueOrder',
  fallback: 'soonest',
  schema: z.enum(['soonest', 'latest']),
};

export const voterNotesByStakeSetting: Setting<boolean> = {
  key: 'view.voterNotesByStake',
  fallback: false,
  schema: z.boolean(),
};

export const expandPreferencesSetting: Setting<boolean> = {
  key: 'preferences.expandAll',
  fallback: false,
  schema: z.boolean(),
};

// What the app remembers in the background.

/** The verified role notifications act for, or null for the first one held. */
export const notificationRoleSetting: Setting<string | null> = {
  key: 'notificationRole',
  fallback: null,
  schema: z.string(),
};

/** The AI model picked for one role, or null for the site's default. */
export const aiModelSetting = (
  network: number,
  role: string,
  credential: string,
): Setting<string | null> => ({
  key: `aiModel:${network}:${role}:${credential}`,
  fallback: null,
  schema: z.string(),
});

/** The device copy of `lib/preferences`, which restores it if it is lost. */
export const preferencesCopySetting: Setting<unknown> = {
  key: '1694.preferences',
  fallback: null,
  schema: z.unknown(),
};

// What the server last published.

export const siteDisplaySetting = (
  locale: string,
): Setting<SiteDisplay | null> => ({
  key: `${SERVER}siteDisplay:${locale}`,
  fallback: null,
  // A notice may have ended while the site was closed.
  schema: siteDisplaySchema.transform((display) => ({
    ...display,
    notice:
      display.notice && Date.parse(display.notice.endsAt) > Date.now()
        ? display.notice
        : null,
  })),
});
