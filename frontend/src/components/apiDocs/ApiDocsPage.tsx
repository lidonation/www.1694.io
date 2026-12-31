import { ApiIntroduction } from './ApiIntroduction';
import { ApiReference } from './ApiReference';

/** The public API: our introduction, then every endpoint while it is on. */
export function ApiDocsPage({
  base,
  enabled,
}: {
  base: string;
  enabled: boolean;
}) {
  const introduction = <ApiIntroduction base={base} enabled={enabled} />;
  return (
    <div data-wide-page className="[--api-list-width:288px]">
      {enabled ? (
        <ApiReference base={base} introduction={introduction} />
      ) : (
        introduction
      )}
    </div>
  );
}
