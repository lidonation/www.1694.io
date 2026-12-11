import { permanentRedirect } from 'next/navigation';

/** The queue moved into the review area (spec 18 section 3). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  permanentRedirect(`/${locale}/review/changes`);
}
