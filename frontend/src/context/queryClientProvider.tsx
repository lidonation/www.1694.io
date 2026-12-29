'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { onSessionEnded } from '@/auth/sessionState';
import { forgetPersonalAnswers, keepAnswers } from '@/lib/offline/answers';
import { savedItems } from '@/lib/offline/store';
import { onWipe } from '@/lib/offline/wipe';

interface Props {
  children: React.ReactNode;
}

const RETRIES = 3;
/** Saving again what a release dropped never competes with loading (#898). */
const RESTORE_MS = 5000;

async function restoreChosen(client: QueryClient) {
  const chosen = await savedItems().catch(() => []);
  if (!chosen.length) return;
  const { restoreItems } = await import('@/lib/offline/saveItem');
  if (!navigator.locks) return restoreItems(client);
  // One tab does it for all of them.
  await navigator.locks.request(
    '1694.restore-items',
    { ifAvailable: true },
    async (lock) => {
      if (lock) await restoreItems(client);
    },
  );
}

function QueryProvider(props: Props) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // `always`: without a connection a read fails, so the page says so,
          // and a send fails instead of waiting to be sent later (#897).
          queries: {
            networkMode: 'always',
            refetchOnReconnect: true,
            refetchOnWindowFocus: false,
            retry: (failures) => navigator.onLine && failures < RETRIES,
          },
          mutations: { networkMode: 'always' },
        },
      }),
  );
  useEffect(() => {
    const forget = () => forgetPersonalAnswers(client);
    const stops = [keepAnswers(client), onWipe(forget), onSessionEnded(forget)];
    const timer = setTimeout(
      () => void restoreChosen(client).catch(() => {}),
      RESTORE_MS,
    );
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, [client]);
  return (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  );
}
export default QueryProvider;
