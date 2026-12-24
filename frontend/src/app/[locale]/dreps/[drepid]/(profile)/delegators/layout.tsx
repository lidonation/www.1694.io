import type { ReactNode } from 'react';
import { ProfileTabJsonLd } from '@/components/dreps/profile/ProfileTabJsonLd';
import {
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';

export function generateMetadata({ params }: { params: ProfileRouteParams }) {
  return profileTabMetadata(params, 'delegators');
}

export default function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: ProfileRouteParams;
}) {
  return (
    <>
      <ProfileTabJsonLd params={params} tab="delegators" />
      {children}
    </>
  );
}
