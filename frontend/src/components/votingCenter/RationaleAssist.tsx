'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { AiModelPicker } from './AiModelPicker';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing, raisedPanel } from '@/components/ui/classes';
import { onAiConnected, startAiConnect } from '@/lib/aiAssist/connect';
import { useAiModel } from '@/lib/aiAssist/modelPreference';
import { setAiPanelOpen, useAiPanelOpen } from '@/lib/aiAssist/panelPreference';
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
  getAiModels,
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
  | 'modelUnavailable'
  | 'unavailable'
  | 'failed';

function assistProblem(error: unknown): Problem {
  const code = (error as { response?: { data?: { code?: unknown } } })?.response
    ?.data?.code;
  if (code === 'ai_provider_not_connected') return 'notConnected';
  if (code === 'ai_unauthorized') return 'unauthorized';
  if (code === 'ai_assist_unavailable') return 'unavailable';
  if (code === 'ai_model_unavailable') return 'modelUnavailable';
  if (code === 'ai_payment_required') return 'paymentRequired';
  if (code === 'ai_rate_limited' || responseStatus(error) === 429)
    return 'rateLimited';
  return 'failed';
}

/** The provider's own explanation, when the backend passed one through. */
function providerDetail(error: unknown): string | null {
  const detail = (error as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail.trim() : null;
}

function panelStatus(
  query: { isError: boolean; isSuccess: boolean },
  connected: boolean,
) {
  if (query.isError) return 'loadFailed';
  if (!query.isSuccess) return null;
  return connected ? 'connected' : 'hint';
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
  resumable,
}: {
  scope: RationaleScope;
  actionType: ChecklistActionType | null;
  checklist: ChecklistDraft | undefined;
  disabled?: boolean;
  onSummary: (summary: string) => void;
  onChecklist: (next: ChecklistDraft) => void;
  /** In the rationale dialog: a full-page approval comes back with the dialog open again. */
  resumable?: boolean;
}) {
  const t = useTranslations('votingCenter.assist');
  const questions = useTranslations('votingCenter.checklist.questions');
  const locale = useLocale();
  const titleId = useId();
  const role = aiRole(scope);
  const queryClient = useQueryClient();
  const open = useAiPanelOpen();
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
  const [detail, setDetail] = useState<string | null>(null);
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
  const connection = connections.data?.providers.find(
    (provider) => provider.id === PROVIDER,
  )?.connection;
  const [model, setModel] = useAiModel(scope.network, role, scope.credential);
  const catalogKey = ['openrouter-models', role, scope.credential];
  const catalog = useQuery({
    queryKey: catalogKey,
    queryFn: ({ signal }) => getAiModels(role, scope.credential, signal),
    enabled: Boolean(open && connection && data && type),
    staleTime: 15 * 60_000,
    retry: false,
  });
  if (!data || !type || connections.data?.available === false) return null;
  const busy = disabled || pending !== null;

  const connect = async () => {
    setPending('connect');
    setProblem(null);
    setDetail(null);
    try {
      await startAiConnect(
        PROVIDER,
        role,
        locale,
        scope.credential,
        resumable ? scope.actionRef : undefined,
      );
    } catch {
      setProblem('connectFailed');
    } finally {
      setPending(null);
    }
  };
  const disconnect = async () => {
    setPending('disconnect');
    setProblem(null);
    setDetail(null);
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
    setDetail(null);
    setResult(null);
    setInserted(false);
    try {
      const reply = await requestRationaleAssist(scope, {
        provider: PROVIDER,
        ...(model && { model }),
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
      setDetail(providerDetail(error));
      if (next === 'modelUnavailable')
        void queryClient.invalidateQueries({ queryKey: catalogKey });
      if (next === 'unauthorized' || next === 'notConnected')
        void queryClient.invalidateQueries({ queryKey });
    } finally {
      setPending(null);
    }
  };

  const status = panelStatus(connections, Boolean(connection));
  return (
    <section
      aria-labelledby={titleId}
      aria-busy={pending === 'draft'}
      className={raisedPanel}
    >
      <Collapsible
        open={open}
        onOpenChange={(next) => setAiPanelOpen(next)}
        className="gap-space-3 flex flex-col"
      >
        <div className="gap-space-1 flex flex-col">
          <h2 id={titleId} className="type-title-md">
            <CollapsibleTrigger
              className={cx(
                'group rounded-small gap-space-3 flex min-h-11 w-full items-center justify-between text-start',
                focusRing,
              )}
            >
              {t('title')}
              <span className="transition-transform group-data-open:rotate-180 motion-reduce:transition-none">
                <Icon name="chevron-down" size={20} />
              </span>
            </CollapsibleTrigger>
          </h2>
          <p role="status" className="type-caption text-text-secondary">
            {status && t(status)}
          </p>
        </div>
        <CollapsiblePanel className="gap-space-3 flex flex-col">
          <p>{t('intro')}</p>
          <p className="type-caption text-text-secondary">{t('privacy')}</p>
          {connections.isSuccess &&
            (connection ? (
              <>
                {catalog.data ? (
                  <AiModelPicker
                    catalog={catalog.data}
                    model={model}
                    onChange={(next) => {
                      setModel(next);
                      if (problem === 'modelUnavailable') setProblem(null);
                    }}
                    disabled={busy}
                  />
                ) : catalog.isError ? (
                  <div className="gap-space-2 flex flex-wrap items-center">
                    <p className="type-caption text-text-secondary">
                      {t('modelError')}
                    </p>
                    <Button
                      type="button"
                      variant="text"
                      disabled={busy || catalog.isFetching}
                      onClick={() => void catalog.refetch()}
                    >
                      {t('modelRetry')}
                    </Button>
                  </div>
                ) : (
                  <p className="type-caption text-text-secondary">
                    {t('modelLoading')}
                  </p>
                )}
                <div className="gap-space-3 flex flex-wrap items-center">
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
          {problem && (
            <div role="alert" className="text-status-danger">
              <p>{t(problem)}</p>
              {detail && <p>{t('providerSaid', { detail })}</p>}
            </div>
          )}
          {result && (
            <div className="gap-space-2 flex flex-col">
              <p role="status">{t('filled', { count: result.filled })}</p>
              <p className="type-caption text-text-secondary">{t('check')}</p>
              <h3 className="type-title-sm">{t('summaryTitle')}</h3>
              <blockquote className="border-border-control bg-surface-sunken p-space-3 border-s-4 whitespace-pre-wrap">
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
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
