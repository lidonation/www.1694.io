import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReviewArea } from '@/components/review/ReviewArea';
import { isEntitySlug } from '@/lib/entityRoutes';
import { sectionLabels } from '@/lib/reviewCopy';
import { isReviewSection } from '@/lib/reviewRoutes';
import { isReviewId } from '@/services/requests/reviewer';

type Params = { params: Promise<{ parts?: string[] }> };

/** An address this area has a page for; anything else is the site's not-found page. */
function parse(parts: string[]) {
  const [section, id] = parts as [string | undefined, string?];
  if (!section) return parts.length ? null : { section: undefined };
  if (!isReviewSection(section) || parts.length > 2) return null;
  if (id === undefined) return { section };
  const valid =
    section === 'claims' ||
    section === 'disputes' ||
    section === 'plutus' ||
    section === 'ties'
      ? isReviewId(section, id)
      : (section === 'changes' || section === 'entities') && isEntitySlug(id);
  return valid ? { section, id } : null;
}

/** Item titles need the item, which only the reviewer's browser may read (decision 16). */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { parts = [] } = await params;
  const page = parse(parts);
  return {
    title: {
      absolute:
        page?.section && !page.id
          ? `${sectionLabels[page.section]} · Review · 1694.io`
          : 'Review · 1694.io',
    },
    robots: { index: false, follow: false },
  };
}

export default async function Page({ params }: Params) {
  const { parts = [] } = await params;
  const page = parse(parts);
  if (!page) notFound();
  return <ReviewArea section={page.section} id={page.id} />;
}
