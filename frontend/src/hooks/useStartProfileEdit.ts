'use client';
import { useContext, type MouseEvent } from 'react';
import { useWallet } from '@/context/globalContext';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';

export function useStartProfileEdit(profileId?: string | null) {
  const { setUserInfo, currentLocale } = useWallet();
  const registry = useContext(UnsavedChangesContext);
  return (event?: MouseEvent<HTMLElement>, onNavigate?: () => void) => {
    if (event) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
    }
    const initialize = () => {
      setUserInfo({ dRepClaimInfo: { dRepIDToClaimBech32: profileId } });
      onNavigate?.();
    };
    if (registry)
      registry.requestHandoff(
        initialize,
        `/${currentLocale}/dreps/workflow/profile/update/step1`,
      );
    else initialize();
  };
}
