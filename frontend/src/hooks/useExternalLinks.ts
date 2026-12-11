'use client';

import { usePreferences } from './usePreferences';
import { externalHandoff, governanceActionLinks } from '@/lib/external/urls';
import type {
  GovernanceOptions,
  LinkId,
  PlainKind,
} from '@/lib/external/types';

export function useExternalLinks() {
  const { preferences } = usePreferences();
  const options = { explorer: preferences.explorer };
  return {
    link: (kind: PlainKind, id = '') => externalHandoff(kind, id, options),
    governance: (
      id: LinkId,
      context: Pick<GovernanceOptions, 'single' | 'currentActionId'> = {},
    ) =>
      governanceActionLinks(id, {
        ...options,
        view: preferences.governanceActionView,
        ...context,
      }),
  };
}
