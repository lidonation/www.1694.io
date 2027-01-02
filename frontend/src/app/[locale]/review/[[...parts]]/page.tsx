import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReviewArea } from '@/components/review/ReviewArea';
import { isEntitySlug } from '@/lib/entityRoutes';
import { sectionLabels } from '@/lib/reviewCopy';
import { isReviewSection } from '@/lib/reviewRoutes';
import { isReviewId } from '@/services/requests/reviewer';

type Params = { params: Promise<{ parts?: string[] }> };

/** A project ID can hold characters that an address escapes, and Next.js hands them over as written. */
function decoded(part: string | undefined) {
  try {
    return part && decodeURIComponent(part);
  } catch {
    return '';
  }
}

/** An address this area has a page for; anything else is the site's not-found page. */
function parse(parts: string[]) {
  const [section, item] = parts as [string | undefined, string?];
  const id = section === 'kinds' ? decoded(item) : item;
  if (!section) return parts.length ? null : { section: undefined };
  if (!isReviewSection(section) || parts.length > 3) return null;
  if (id === undefined) return { section };
  if (parts.length === 3) {
    return section === 'entities' && parts[2] === 'merge' && isEntitySlug(id)
      ? { section, id, merge: true }
      : null;
  }
  const valid =
    section === 'claims' ||
    section === 'disputes' ||
    section === 'plutus' ||
    section === 'ties' ||
    section === 'treasury' ||
    section === 'kinds'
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

export default async function Page({
  params,
  searchParams,
}: Params & { searchParams: Promise<{ with?: string | string[] }> }) {
  const { parts = [] } = await params;
  const page = parse(parts);
  if (!page) notFound();
  if (page.merge) {
    const { with: other } = await searchParams;
    if (
      other !== undefined &&
      (typeof other !== 'string' || !isEntitySlug(other) || other === page.id)
    )
      notFound();
    return (
      <ReviewArea
        section={page.section}
        id={page.id}
        merge
        mergeWith={typeof other === 'string' ? other : undefined}
      />
    );
  }
  return <ReviewArea section={page.section} id={page.id} />;
}
