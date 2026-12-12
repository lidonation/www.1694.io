'use client';

import { usePathname } from 'next/navigation';
import { SiteNotFound } from '../../not-found';

export default function NotFound() {
  return <SiteNotFound pathname={usePathname()} directory />;
}
