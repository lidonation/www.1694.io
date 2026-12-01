import type { Metadata } from 'next';
import AboutDreps from '@/components/learn/AboutDreps';
import { editorialMetadata } from '@/lib/editorialMetadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return editorialMetadata(locale, 'aboutDreps');
}

export default function Page() {
  return <AboutDreps />;
}
