'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { useLinkStatus } from 'next/link';
import { ActionPageLoading } from './ActionPageLoading';

const NavigationPending = createContext<Dispatch<
  SetStateAction<boolean>
> | null>(null);

export function ActionPageNavigation({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState(false);
  return (
    <NavigationPending.Provider value={setPending}>
      <div
        className="min-w-0"
        hidden={pending}
        inert={pending || undefined}
        data-action-page-content
      >
        {children}
      </div>
      {pending && <ActionPageLoading />}
    </NavigationPending.Provider>
  );
}

// Keep the link mounted while loading so Next can report completion or failure.
export function ActionPageLinkPending() {
  const { pending } = useLinkStatus();
  const setPending = useContext(NavigationPending);
  useEffect(() => {
    setPending?.(pending);
    return () => setPending?.(false);
  }, [pending, setPending]);
  return null;
}
