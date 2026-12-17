'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { cx, raisedPanel } from '@/components/ui/classes';
import { onAiConnected, startAiConnect } from '@/lib/aiAssist/connect';
import {
  checklistItems,
  checklistVersion,
  citationFragment,
} from '@/lib/votingCenter/constitutionChecklist';
import type {
  ChecklistActionType,
  ChecklistDraft,
} from '@/lib/votingCenter/constitutionChecklist.types';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';
import {
  aiRole,
  disconnectAiProvider,
  getAiConnections,
  requestRationaleAssist,
  type RationaleAssist as Assist,
} from '@/services/requests/aiAssist';
import { responseStatus } from '@/services/requests/votingCenter';

const PROVIDER = 'openrouter';
type Problem =
  | 'connectFailed'
  | 'notConnected'
  | 'unauthorized'
  | 'paymentRequired'
  | 'rateLimited'
  | 'unavailable'
  | 'failed';

function assistProblem(error: unknown): Problem {
  const code = (error as { response?: { data?: { code?: unknown } } })?.response
    ?.data?.code;
  if (code === 'ai_provider_not_connected') return 'notConnected';
  if (code === 'ai_unauthorized') return 'unauthorized';
  if (code === 'ai_assist_unavailable') return 'unavailable';
  if (code === 'ai_payment_required') return 'paymentRequired';
  if (code === 'ai_rate_limited' || responseStatus(error) === 429)
    return 'rateLimited';
  return 'failed';
}

/** Fills only questions the person has not touched, so their own answers always win. */
export function mergeAssistChecklist(
  base: ChecklistDraft,
  answers: Assist['checklist'],
) {
  const data = checklistVersion(base.version);
  const next = { ...base, answers: { ...base.answers } };
  let filled = 0;
  for (const item of data ? checklistItems(data, base.actionType) : []) {
    const suggested = answers[item.id];
    const current = base.answers[item.id];
    if (!suggested || current?.mark || current?.comment.trim()) continue;
    next.answers[item.id] = { ...suggested };
    filled++;
  }
  return { next, filled };
}

export function RationaleAssist({
  scope,
  actionType,
  checklist,
  disabled,
  onSummary,
  onChecklist,
}: {
  scope: RationaleScope;
  actionType: ChecklistActionType | null;
  checklist: ChecklistDraft | undefined;
  disabled?: boolean;
  onSummary: (summary: string) => void;
  onChecklist: (next: ChecklistDraft) => void;
}) {
  const t = useTranslations('votingCenter.assist');
  const questions = useTranslations('votingCenter.checklist.questions');
  const locale = useLocale();
  const titleId = useId();
  const role = aiRole(scope);
  const queryClient = useQueryClient();
  const queryKey = ['voting-center-ai', role, scope.credential];
  const connections = useQuery({
    queryKey,
    queryFn: ({ signal }) => getAiConnections(role, scope.credential, signal),
    retry: false,
  });
  useEffect(
    () =>
      onAiConnected((event) => {
        if (event.role === role)
          void queryClient.invalidateQueries({ queryKey });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, scope.credential],
  );
  const [pending, setPending] = useState<
    'connect' | 'draft' | 'disconnect' | null
  >(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<{
    summary: string;
    filled: number;
  } | null>(null);
  const [inserted, setInserted] = useState(false);
  // A draft takes a while; its answers merge into the checklist as it is when they arrive.
  const latest = useRef({ checklist, onChecklist });
  useLayoutEffect(() => {
    latest.current = { checklist, onChecklist };
  });

  const generation = useRef(0);
  useLayoutEffect(() => {
    const next = generation.current + 1;
    return () => {
      generation.current = next;
    };
  }, [scope.actionRef, scope.network, scope.credential, role, disabled]);

  const data = checklistVersion(checklist?.version);
  const type = checklist?.actionType ?? actionType;
  if (!data || !type || connections.data?.available === false) return null;
  const connection = connections.data?.providers.find(
    (provider) => provider.id === PROVIDER,
  )?.connection;
  const busy = disabled || pending !== null;

  const connect = async () => {
    setPending('connect');
    setProblem(null);
    try {
      await startAiConnect(PROVIDER, role, locale, scope.credential);
    } catch {
      setProblem('connectFailed');
    } finally {
      setPending(null);
    }
  };
  const disconnect = async () => {
    setPending('disconnect');
    setProblem(null);
    try {
      await disconnectAiProvider(PROVIDER, role, scope.credential);
      setResult(null);
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setProblem('failed');
    } finally {
      setPending(null);
    }
  };
  const draft = async () => {
    const started = generation.current;
    setPending('draft');
    setProblem(null);
    setResult(null);
    setInserted(false);
    try {
      const reply = await requestRationaleAssist(scope, {
        provider: PROVIDER,
        locale,
        constitutionHash: data.anchorHash,
        items: checklistItems(data, type).map((item) => ({
          id: item.id,
          question: questions(item.message),
          sections: [...new Set(item.citations.map(citationFragment))],
        })),
      });
      if (started !== generation.current) return;
      const { next, filled } = mergeAssistChecklist(
        latest.current.checklist ?? {
          version: data.version,
          actionType: type,
          include: false,
          answers: {},
        },
        reply.checklist,
      );
      if (filled) latest.current.onChecklist(next);
      setResult({ summary: reply.summary, filled });
    } catch (error) {
      if (started !== generation.current) return;
      const next = assistProblem(error);
      setProblem(next);
      if (next === 'unauthorized' || next === 'notConnected')
        void queryClient.invalidateQueries({ queryKey });
    } finally {
      setPending(null);
    }
  };

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={pending === 'draft'}
      className={cx(raisedPanel, 'flex flex-col gap-3')}
    >
      <h2 id={titleId} className="type-title-md">
        {t('title')}
      </h2>
      <p>{t('intro')}</p>
      <p className="type-caption text-text-secondary">{t('privacy')}</p>
      {connections.isError && <p role="status">{t('loadFailed')}</p>}
      {connections.isSuccess &&
        (connection ? (
          <>
            <p role="status">{t('connected')}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                pending={pending === 'draft'}
                pendingLabel={t('generating')}
                disabled={busy}
                onClick={() => void draft()}
              >
                {t('generate')}
              </Button>
              <Link
                href={`https://openrouter.ai/keys/${connection.keyHash}`}
                external
              >
                {t('manage')}
              </Link>
              <Button
                type="button"
                variant="text"
                disabled={busy}
                onClick={() => void disconnect()}
              >
                {t('disconnect')}
              </Button>
            </div>
          </>
        ) : (
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void connect()}
            >
              {t('connect')}
            </Button>
          </div>
        ))}
      {problem && <p role="alert">{t(problem)}</p>}
      {result && (
        <div className="flex flex-col gap-2">
          <p role="status">{t('filled', { count: result.filled })}</p>
          <p className="type-caption text-text-secondary">{t('check')}</p>
          <h3 className="type-title-sm">{t('summaryTitle')}</h3>
          <blockquote className="border-border-control bg-surface-sunken border-s-4 p-3 whitespace-pre-wrap">
            {result.summary}
          </blockquote>
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || inserted}
              onClick={() => {
                onSummary(result.summary);
                setInserted(true);
              }}
            >
              {t('insert')}
            </Button>
          </div>
          {inserted && <p role="status">{t('inserted')}</p>}
        </div>
      )}
    </section>
  );
}
