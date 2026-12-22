'use client';

import { useEffect, type ReactNode } from 'react';
import { SettingsContext } from '@/hooks/useSettings';
import { settings, type SettingsService } from '@/lib/settings/service';

/** Hands the settings service to the whole app and loads it at boot. */
export function SettingsProvider({
  service = settings,
  children,
}: {
  service?: SettingsService;
  children: ReactNode;
}) {
  useEffect(() => service.start(), [service]);
  return (
    <SettingsContext.Provider value={service}>
      {children}
    </SettingsContext.Provider>
  );
}
