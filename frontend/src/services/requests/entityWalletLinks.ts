import { z } from 'zod';
import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  managedWalletLinkSchema,
  walletLinkActionSchema,
  withdrawReasonSchema,
} from '@/lib/entityWalletLinks';

async function request(
  slug: string,
  suffix: string,
  signal: AbortSignal,
  reason?: string,
) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/wallet-links${suffix}`,
    {
      method: reason === undefined ? 'GET' : 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers: {
        Accept: 'application/json',
        ...(reason === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(reason === undefined ? {} : { body: JSON.stringify({ reason }) }),
    },
  );
  if (!response.ok) throw new Error(`Wallet links: ${response.status}`);
  return response.json();
}
export async function getManagedWalletLinks(slug: string, signal: AbortSignal) {
  return z
    .array(managedWalletLinkSchema)
    .parse(await request(slug, '', signal));
}
export async function getWalletLinkActions(slug: string, signal: AbortSignal) {
  return z
    .array(walletLinkActionSchema)
    .parse(await request(slug, '/actions', signal));
}
export async function withdrawWalletLink(
  slug: string,
  id: string,
  reason: string,
  signal: AbortSignal,
) {
  z.uuid().parse(id);
  const row = managedWalletLinkSchema.parse(
    await request(
      slug,
      `/${id}/withdraw`,
      signal,
      withdrawReasonSchema.parse(reason),
    ),
  );
  if (row.id !== id || row.state !== 'withdrawn')
    throw new Error('Wrong withdrawal receipt');
  return row;
}
