'use client';

import { useAuth } from '@payloadcms/ui';

export function ExternalModelsNav() {
  const { user } = useAuth();
  return user?.collection === 'staff' && 'role' in user && user.role === 'operator' ? (
    <a className="nav__link" href="/admin/external-models">External models</a>
  ) : null;
}
