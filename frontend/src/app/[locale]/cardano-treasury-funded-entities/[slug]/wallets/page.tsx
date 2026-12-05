import type { Metadata } from 'next';
import { renderEntityTab, type EntityTabParams } from '../entityTabPage';

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function Page({ params }: { params: EntityTabParams }) {
  return renderEntityTab(params, 'wallets');
}
