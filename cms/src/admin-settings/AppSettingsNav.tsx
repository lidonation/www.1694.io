'use client';

import { useAuth } from '@payloadcms/ui';

export function AppSettingsNav() {
  const { user } = useAuth();
  return user?.collection === 'staff' && 'role' in user && user.role === 'operator' ? (
    <a className="nav__link" href="/admin/app-settings">App settings</a>
  ) : null;
}
