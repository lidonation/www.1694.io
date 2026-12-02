import type { ReactNode } from 'react';
import type { Locale } from '@/constants/locales';
import { proposalDetailMetadata } from '@/lib/proposalMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  return proposalDetailMetadata(locale, id);
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
