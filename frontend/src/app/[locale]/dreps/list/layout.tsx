import { routeMessagesLayout } from '@/components/providers/RouteMessages';
import DirectoryLayout from '@/components/directory/DirectoryLayout';
import type { ComponentProps } from 'react';

const MessagesLayout = routeMessagesLayout([
  'delegators',
  'directory',
  'liveStakeObservation',
]);

export default function Layout({
  children,
  params,
}: ComponentProps<typeof MessagesLayout>) {
  return (
    <MessagesLayout params={params}>
      <DirectoryLayout>{children}</DirectoryLayout>
    </MessagesLayout>
  );
}
