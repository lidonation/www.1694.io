'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import type { Survey } from '@/services/requests/surveyDetail';

function LinkedAction({
  id,
  canAnswer,
}: {
  id: string;
  canAnswer: boolean | null;
}) {
  const t = useTranslations('surveyLinks');
  const action = useQuery({
    queryKey: ['surveys', 'linked-action', id],
    queryFn: ({ signal }) => getGovernanceActionDetail(id, signal),
    enabled: canAnswer === true,
    retry: false,
  });
  const record = action.data?.kind === 'ok' ? action.data.data : null;
  const binding =
    canAnswer === null
      ? 'bindingUnknown'
      : !canAnswer
        ? 'bindingClosed'
        : action.isPending
          ? 'bindingChecking'
          : action.isError || !record || record.stale === true
            ? 'bindingUnknown'
            : record.status === 'voting'
              ? 'bindingOpen'
              : 'bindingClosed';
  return (
    <li className="space-y-1">
      <Link
        href={`/cardano-governance-actions/${id}`}
        className="text-text-link wrap-anywhere underline"
      >
        {record?.title || id}
      </Link>
      <p className="text-text-secondary">{t(binding)}</p>
    </li>
  );
}

export function SurveyLinkedActions({
  links,
  canAnswer,
}: {
  links: Survey['linked_actions'];
  canAnswer: boolean | null;
}) {
  const t = useTranslations('surveyLinks');
  const heading = useId();
  const ids = new Set(
    links
      .filter(({ valid }) => valid)
      .map(({ tx_hash, index }) =>
        canonicalGovernanceActionId(`${tx_hash}#${index}`),
      )
      .filter((id) => id !== null),
  );
  if (!ids.size) return null;
  return (
    <section aria-labelledby={heading} className="mb-6 min-w-0 space-y-3">
      <h2 id={heading} className="type-title-sm">
        {t('linkedTo')}
      </h2>
      <ul className="space-y-3">
        {[...ids].map((id) => (
          <LinkedAction key={id} id={id} canAnswer={canAnswer} />
        ))}
      </ul>
    </section>
  );
}
