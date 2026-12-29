'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { Trend } from './SentimentPanel';
import { z } from 'zod';
import {
  StakeholderViewCta,
  useActionAssignment,
} from '@/components/surveys/StakeholderView';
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
const notCounted = z.object({
  walletsWithoutDrep: count,
  votingBodyAnswers: count,
});
const response = z.object({
  action: z.string(),
  network: panel.extend({ notCounted }).nullable(),
  pool: panel
    .extend({ delegatorsWithoutDrep: count, privateNoteCount: count })
    .nullable(),
});

const partial = z
  .strictObject({
    state: z.literal('partial'),
    epoch: count,
    counts: sentimentPanelData.shape.counts.nullable(),
    stakeLovelace: sentimentPanelData.shape.stakeLovelace.nullable(),
    trend: sentimentPanelData.shape.trend.max(64),
    notCounted: notCounted.optional(),
  })
  .refine((p) => Boolean(p.counts || p.stakeLovelace || p.trend.length));
const publicResponse = z.object({
  action: z.string(),
  network: z.union([partial, response.shape.network]),
});
function PartialNetwork({ data }: { data: z.infer<typeof partial> }) {
  const t = useTranslations('votingCenter');
  const format = useFormatter();
  return (
    <section className="gap-space-3 grid min-w-0 wrap-anywhere">
      <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
      <p className="type-body-strong">
        {t('actionSentiment.partial')} · {t('epoch', { epoch: data.epoch })}
      </p>
      {data.counts || data.stakeLovelace ? (
        <div
          data-table-scroll
          role="region"
          tabIndex={0}
          aria-label={t('actionSentiment.partial')}
        >
          <table className="type-body-small w-full min-w-[24rem] table-fixed text-start">
            <caption className="sr-only">
              {t('actionSentiment.partial')}
            </caption>
            <thead>
              <tr>
                {(['choice', 'headcount', 'stake'] as const).map((key) => (
                  <th className="text-start" scope="col" key={key}>
                    {t(`sentiment.columns.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(['yes', 'no', 'abstain'] as const).map((key) => (
                <tr
                  className="[&>*]:border-border-subtle [&>*]:border-t"
                  key={key}
                >
                  <th scope="row" className="py-space-2 text-start">
                    {t(`choice.${key}`)}
                  </th>
                  <td>
                    {data.counts
                      ? format.number(data.counts[key])
                      : t('read.unavailable')}
                  </td>
                  <td>
                    {data.stakeLovelace ? (
                      <Money
                        lovelace={data.stakeLovelace[key]}
                        context="headline"
                      />
                    ) : (
                      t('read.unavailable')
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          {t('sentiment.columns.headcount')} / {t('sentiment.columns.stake')}:{' '}
          {t('read.unavailable')}
        </p>
      )}
      {data.notCounted && (
        <p className="type-caption text-text-secondary">
          {t('actionSentiment.notCounted', data.notCounted)}
        </p>
      )}
      {data.trend.length ? (
        <Trend points={data.trend} />
      ) : (
        <p>
          {t('sentiment.trend.heading')}: {t('read.unavailable')}
        </p>
      )}
    </section>
  );
}
async function readPublic(action: string, signal: AbortSignal) {
  const { data } = await axios.get(
    `/voting-center/actions/${encodeURIComponent(action)}/network-sentiment`,
    { signal, withCredentials: false },
  );
  const parsed = publicResponse.parse(data);
  if (
    parsed.action !== action ||
    (parsed.network &&
      'flags' in parsed.network &&
      parsed.network.flags.differs)
  )
    throw new Error('Unexpected public sentiment');
  return { ...parsed, pool: null };
}

type Audience =
  | { role: GovernanceRole; credential: string; networkOnly?: boolean }
  | { role?: never; credential?: never; networkOnly: true };

function useActionSentiment({
  action,
  role,
  credential,
  networkOnly,
  enabled = true,
}: { action: string; enabled?: boolean } & Audience) {
  return useQuery({
    queryKey: role
      ? votingCenterKey(
          credential,
          role,
          networkOnly ? 'network-sentiment' : 'sentiment',
          action,
        )
      : ['public-network-sentiment', action],
    queryFn: async ({ signal }) => {
      if (!role) return readPublic(action, signal);
      const result = await axios
        .get(`/voting-center/actions/${encodeURIComponent(action)}/sentiment`, {
          signal,
          withCredentials: true,
        })
        .catch((error: unknown) => {
          if (networkOnly && !signal.aborted) return null;
          throw error;
        });
      if (!result) return readPublic(action, signal);
      const parsed = response.parse(result.data);
      if (parsed.action !== action)
        throw new Error('Sentiment action mismatch');
      return parsed;
    },
    enabled,
    retry: false,
  });
}

function noMatchingSurvey({
  pool,
  network,
}: {
  pool?: unknown;
  network?: unknown;
}) {
  return pool === null && network === null;
}

export function usePoolSurveyMissing(credential: string, action?: string) {
  const query = useActionSentiment({
    action: action ?? '',
    credential,
    role: 'spo',
    enabled: Boolean(action),
  });
  return Boolean(action && query.isSuccess && noMatchingSurvey(query.data));
}

export function ActionSentiment({
  action,
  role,
  credential,
  networkOnly,
  invite = false,
}: { action: string; invite?: boolean } & Audience) {
  const t = useTranslations('votingCenter');
  const query = useActionSentiment({ action, role, credential, networkOnly });
  // The page's survey list shares this read, so its data can be here uninvited.
  const assignment = useActionAssignment(action, invite).data;
  const poll = invite && assignment?.stakeholder;
  if (query.isPending)
    return (
      <section aria-busy="true">
        <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
        <progress aria-label={t('actionSentiment.network')} />
      </section>
    );
  if (query.isError)
    return (
      <section className="gap-space-3 grid">
        <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
        <Alert kind="warning" title={t('sentiment.unavailable.title')}>
          {!networkOnly && t('sentiment.unavailable.body')}
        </Alert>
        <div>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('failed.retry')}
          </Button>
        </div>
        {poll && <StakeholderViewCta poll={poll} prominent={false} />}
      </section>
    );
  const { network, pool } = query.data;
  // Unreadable counts are not an empty poll, and wallets without a DRep answer
  // it too, outside the counts.
  const unanswered =
    !network ||
    Boolean(
      network.counts &&
      !(network.counts.yes + network.counts.no + network.counts.abstain) &&
      !('notCounted' in network && network.notCounted?.walletsWithoutDrep),
    );
  if (poll && unanswered)
    return (
      <section className="gap-space-3 grid min-w-0" data-action-sentiment>
        <h2 className="type-title-md">{t('actionSentiment.network')}</h2>
        <StakeholderViewCta poll={poll} prominent />
      </section>
    );
  return (
    <div className="gap-space-5 grid min-w-0" data-action-sentiment>
      {!networkOnly && role === 'spo' && noMatchingSurvey(query.data) && (
        <p className="type-body-small text-text-secondary">
          {t('actionSentiment.noMatch')}
        </p>
      )}
      {!networkOnly && role === 'spo' && pool && (
        <section className="gap-space-3 grid min-w-0">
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
      <section className="gap-space-3 grid min-w-0">
        {network && 'state' in network ? (
          <PartialNetwork data={network} />
        ) : network && 'measuredAmong' in network ? (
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
        {poll && <StakeholderViewCta poll={poll} prominent={false} />}
      </section>
    </div>
  );
}
