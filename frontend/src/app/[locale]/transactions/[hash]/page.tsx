import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { TransactionPage } from '@/components/transactions/TransactionPage';
import { isTransactionHash } from '@/lib/transactions/receipts';

type Props = { params: Promise<{ locale: string; hash: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'transactionPage' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { hash } = await params;
  if (!isTransactionHash(hash)) notFound();
  return <TransactionPage key={hash} hash={hash} />;
}
