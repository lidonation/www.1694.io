import { usePreferences } from '@/hooks/usePreferences';
import { setPreference } from '@/lib/preferences/store';

export function setAiPanelOpen(open: boolean) {
  setPreference('aiPanel', open ? 'on' : 'off');
}

/** Whether the voter last left the AI drafting panel open; closed until they open it. */
export const useAiPanelOpen = () =>
  usePreferences().preferences.aiPanel === 'on';
