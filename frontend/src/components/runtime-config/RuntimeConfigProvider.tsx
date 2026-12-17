'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type {
  PublicRuntimeSettingId,
  RuntimeSettings,
} from '@/lib/runtimeConfig';

const RuntimeConfigContext = createContext<RuntimeSettings | null>(null);

/**
 * Hands the settings a server component resolved (`getRuntimeSettings`) to
 * client components, so the server render and hydration use the same
 * revision. Server routes still gate themselves; this only decides what to
 * render.
 */
export function RuntimeConfigProvider({
  config,
  children,
}: {
  config: RuntimeSettings;
  children: ReactNode;
}) {
  return (
    <RuntimeConfigContext.Provider value={config}>
      {children}
    </RuntimeConfigContext.Provider>
  );
}

export function useRuntimeSetting(id: PublicRuntimeSettingId): boolean {
  const config = useContext(RuntimeConfigContext);
  if (!config)
    throw new Error('useRuntimeSetting needs a RuntimeConfigProvider');
  return config.values[id];
}
