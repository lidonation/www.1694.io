import type { WebpageStructuredData } from '@/lib/webpageStructuredData';

export function WebpageJsonLd({
  data,
}: {
  data: WebpageStructuredData | null;
}) {
  if (data === null) return null;
  // JSON.stringify does not escape HTML script delimiters.
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
