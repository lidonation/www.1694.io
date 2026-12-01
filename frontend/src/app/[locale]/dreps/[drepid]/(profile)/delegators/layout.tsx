import type { ReactNode } from 'react';
import {
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';

export function generateMetadata({ params }: { params: ProfileRouteParams }) {
  return profileTabMetadata(params, 'delegators');
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
