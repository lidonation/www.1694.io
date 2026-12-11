import type { Dispatch, KeyboardEvent, SetStateAction } from 'react';

/**
 * ui-sdk beta.10 suppresses the native Enter and Space click on a
 * CollapsibleTrigger, so the trigger toggles its own controlled state.
 */
export function toggleOnActivationKey(
  setOpen: Dispatch<SetStateAction<boolean>>,
) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
      event.preventDefault();
      setOpen((value) => !value);
    }
  };
}
