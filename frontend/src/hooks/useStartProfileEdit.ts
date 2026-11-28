'use client';
import { useContext, type MouseEvent } from 'react';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';
import { useWallet } from '@/context/globalContext';
import { setItemToLocalStorage } from '@/lib';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';

export function useStartProfileEdit(profileId?: string | null) {
  const draftKey = useAccountDraftKey();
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
      setItemToLocalStorage(draftKey('isUpdating'), true);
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
