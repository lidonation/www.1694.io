'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import type { GovernanceRole } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import axios from '@/services/axiosInstance';
import { SentimentPanel, sentimentPanelData } from './SentimentPanel';
import { votingCenterKey } from './useVotingCenter';

const count = z.number().int().nonnegative();
const panel = sentimentPanelData.extend({
  measuredAmong: count,
  flags: sentimentPanelData.shape.flags.extend({
    differs: sentimentPanelData.shape.flags.shape.differs.default(null),
  }),
});
const response = z.object({
  action: z.string(),
  network: panel
    .extend({
      notCounted: z.object({
        walletsWithoutDrep: count,
        votingBodyAnswers: count,
      }),
    })
    .nullable(),
  pool: panel
    .extend({ delegatorsWithoutDrep: count, privateNoteCount: count })
    .nullable(),
});

export function ActionSentiment({
  action,
  role,
  credential,
}: {
  action: string;
  role: GovernanceRole;
  credential: string;
}) {
  const t = useTranslations('votingCenter');
  const query = useQuery({
    queryKey: votingCenterKey(credential, role, 'sentiment', action),
    queryFn: async ({ signal }) => {
      const { data } = await axios.get(
        `/voting-center/actions/${encodeURIComponent(action)}/sentiment`,
        { signal },
      );
      const parsed = response.parse(data);
      if (parsed.action !== action)
        throw new Error('Sentiment action mismatch');
      return parsed;
    },
    retry: false,
  });
  if (query.isPending) return <p role="status">{t('loading')}</p>;
  if (query.isError)
    return (
      <section className="grid gap-3">
        <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
        <Alert kind="warning" title={t('sentiment.unavailable.title')}>
          {t('sentiment.unavailable.body')}
        </Alert>
        <div>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('failed.retry')}
          </Button>
        </div>
      </section>
    );
  const { network, pool } = query.data;
  return (
    <div className="grid min-w-0 gap-6" data-action-sentiment>
      {role === 'spo' && pool && (
        <section className="grid min-w-0 gap-3">
          <SentimentPanel
            data={pool}
            audience="pool"
            measuredAmong={pool.measuredAmong}
          />
          <p className="type-caption text-text-secondary">
            {t('actionSentiment.poolExcluded', {
              count: pool.delegatorsWithoutDrep,
            })}
          </p>
          <p className="type-caption text-text-secondary">
            {t('actionSentiment.privateNotes', {
              count: pool.privateNoteCount,
            })}
          </p>
        </section>
      )}
      <section className="grid min-w-0 gap-3">
        {network ? (
          <>
            <SentimentPanel
              data={network}
              audience="network"
              measuredAmong={network.measuredAmong}
            />
            <p className="type-caption text-text-secondary">
              {t('actionSentiment.notCounted', network.notCounted)}
            </p>
          </>
        ) : (
          <>
            <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
            <p>{t('actionSentiment.noSurvey')}</p>
          </>
        )}
      </section>
    </div>
  );
}
