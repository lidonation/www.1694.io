'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { Textarea } from '@ui-sdk/react/textarea';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { cx, focusRing, inputBase } from '@/components/ui/classes';
import { onAiConnected, startAiConnect } from '@/lib/aiAssist/connect';
import { useAiModel } from '@/lib/aiAssist/modelPreference';
import {
  clearProposalChat,
  readProposalChat,
  saveProposalChat,
} from '@/lib/votingCenterProposalChat';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';
import { aiRole, getAiConnections } from '@/services/requests/aiAssist';
import {
  askProposal,
  PROPOSAL_HISTORY_LIMIT,
  PROPOSAL_QUESTION_LIMIT,
  type ProposalChatTurn,
} from '@/services/requests/proposalChat';

const errors = {
  ai_provider_not_connected: 'notConnected',
  ai_unauthorized: 'unauthorized',
  ai_payment_required: 'paymentRequired',
  ai_model_unavailable: 'modelUnavailable',
  ai_rate_limited: 'rateLimited',
} as const;

export function ProposalChat({
  scope,
  title,
  resumable,
}: {
  scope: RationaleScope;
  title: string;
  resumable?: boolean;
}) {
  const t = useTranslations('votingCenter.proposalChat');
  const ai = useTranslations('votingCenter.assist');
  const common = useTranslations('common');
  const locale = useLocale();
  const role = aiRole(scope);
  const credential = scope.credential;
  const queryClient = useQueryClient();
  const queryKey = ['voting-center-ai', role, credential];
  const connections = useQuery({
    queryKey,
    queryFn: ({ signal }) => getAiConnections(role, credential, signal),
    retry: false,
  });
  useEffect(
    () =>
      onAiConnected((event) => {
        if (event.role === role)
          void queryClient.invalidateQueries({
            queryKey: ['voting-center-ai', role, credential],
          });
      }),
    [queryClient, role, credential],
  );
  const [model] = useAiModel(scope.network, role, credential);
  const [panel, setPanel] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [turns, setTurns] = useState<ProposalChatTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const privacyId = useId();
  const connected = connections.data?.providers.some(
    ({ id, connection }) => id === 'openrouter' && connection,
  );

  // Restore this voter's chat for the proposal; switching proposal or credential swaps it.
  const chatKey = `${scope.network}:${scope.role ?? ''}:${credential}:${scope.actionRef}`;
  const [loadedChat, setLoadedChat] = useState<string | null>(null);
  if (connected && loadedChat !== chatKey) {
    setLoadedChat(chatKey);
    setTurns(readProposalChat(scope));
    setAsking(null);
    setProblem(null);
  }
  useEffect(() => () => request.current?.abort(), [chatKey]);

  useEffect(() => {
    const log = transcript.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, asking, expanded, panel]);

  if (connections.data?.available === false) return null;

  async function connect() {
    setConnecting(true);
    setProblem(null);
    try {
      await startAiConnect(
        'openrouter',
        role,
        locale,
        credential,
        resumable ? scope.actionRef : undefined,
      );
    } catch {
      setProblem(ai('connectFailed'));
    } finally {
      setConnecting(false);
    }
  }

  async function send() {
    const text = question.trim();
    if (!text || !connected || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setAsking(text);
    setQuestion('');
    setProblem(null);
    try {
      const { answer } = await askProposal(
        scope,
        {
          locale,
          ...(model && { model }),
          question: text,
          history: turns.slice(-PROPOSAL_HISTORY_LIMIT),
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        const next = [...turns, { question: text, answer }];
        setTurns(next);
        saveProposalChat(scope, next);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setQuestion(text);
      const failure = (
        error as { response?: { data?: { code?: string; detail?: string } } }
      )?.response?.data;
      const code = failure?.code;
      const key =
        code && Object.hasOwn(errors, code)
          ? errors[code as keyof typeof errors]
          : null;
      const message = key ? ai(key) : t('failed');
      setProblem(
        failure?.detail
          ? `${message} ${ai('providerSaid', { detail: failure.detail })}`
          : message,
      );
      if (key === 'notConnected' || key === 'unauthorized')
        void queryClient.invalidateQueries({ queryKey });
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setAsking(null);
    }
  }

  const content = (
    <div
      className={cx(
        'flex min-h-0 min-w-0 flex-col gap-3',
        expanded && 'mx-auto h-full w-full max-w-3xl pb-3',
      )}
    >
      <p className="type-caption text-text-secondary [overflow-wrap:anywhere]">
        {title}
      </p>
      {connections.isPending ? (
        <p role="status" className="type-body-small">
          {t('checking')}
        </p>
      ) : connections.isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="type-body-small">
            {ai('loadFailed')}
          </p>
          <Button
            variant="secondary"
            onClick={() => void connections.refetch()}
          >
            {ai('modelRetry')}
          </Button>
        </div>
      ) : !connected ? (
        <div className="flex flex-col items-start gap-3">
          <p className="type-body-small text-text-secondary">
            {t('connectHint')}
          </p>
          <Button onClick={connect} pending={connecting}>
            {ai('connect')}
          </Button>
        </div>
      ) : (
        <>
          <div
            ref={transcript}
            className={cx(
              'flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-1',
              expanded
                ? 'flex-1 [@media(max-height:30rem)]:max-h-60'
                : 'max-h-56',
            )}
          >
            {!turns.length && !asking && (
              <div className="bg-surface-sunken rounded-medium flex flex-col gap-3 p-3">
                <p className="type-body-small">{t('intro')}</p>
                <div className="flex flex-wrap gap-2">
                  {(['summary', 'changes'] as const).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className={cx(
                        'type-caption-strong rounded-pill border-border-control bg-surface-raised ui-hover:bg-surface-sunken min-h-9 border px-3 text-start',
                        focusRing,
                      )}
                      onClick={() => {
                        setQuestion(t(prompt));
                        input.current?.focus();
                      }}
                    >
                      {t(prompt)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div
              role="log"
              aria-label={t('transcript')}
              className="flex flex-col gap-3"
            >
              {turns.map(({ question, answer }, index) => (
                <div key={index} className="flex flex-col gap-2">
                  <div className="bg-surface-sunken rounded-medium max-w-[90%] self-end px-3 py-2 [overflow-wrap:anywhere]">
                    <p className="type-caption-strong">{t('you')}</p>
                    <p className="type-body-small whitespace-pre-wrap">
                      {question}
                    </p>
                  </div>
                  <div className="border-border-subtle rounded-medium max-w-[90%] self-start border px-3 py-2 [overflow-wrap:anywhere]">
                    <p className="type-caption-strong text-text-secondary">
                      {t('answer')}
                    </p>
                    <p className="type-body-small whitespace-pre-wrap">
                      {answer}
                    </p>
                  </div>
                </div>
              ))}
              {asking && (
                <p className="type-body-small bg-surface-sunken rounded-medium max-w-[90%] self-end px-3 py-2 [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {asking}
                </p>
              )}
            </div>
            {asking && (
              <p role="status" className="type-caption text-text-secondary">
                {t('asking')}
              </p>
            )}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
            className="flex shrink-0 flex-col gap-2"
          >
            <div className="flex items-end gap-2">
              <Textarea
                ref={input}
                aria-label={t('question')}
                aria-describedby={privacyId}
                placeholder={t('placeholder')}
                rows={2}
                maxLength={PROPOSAL_QUESTION_LIMIT}
                value={question}
                onValueChange={setQuestion}
                readOnly={Boolean(asking)}
                className={cx(
                  inputBase,
                  'rounded-medium h-auto min-h-14 resize-none px-3 py-2',
                )}
                onKeyDown={(event) => {
                  if (
                    event.key !== 'Enter' ||
                    event.shiftKey ||
                    event.nativeEvent.isComposing ||
                    event.nativeEvent.keyCode === 229
                  )
                    return;
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }}
              />
              <Button
                type="submit"
                disabled={!question.trim() || Boolean(asking)}
                aria-label={t('send')}
              >
                <Icon name="arrow-up" size={20} />
              </Button>
            </div>
            <div className="flex items-start justify-between gap-2">
              <p id={privacyId} className="type-caption text-text-secondary">
                {t('privacy')}
              </p>
              {turns.length > 0 && !asking && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    clearProposalChat(scope);
                    setTurns([]);
                  }}
                >
                  {t('clear')}
                </Button>
              )}
            </div>
          </form>
        </>
      )}
      {problem && (
        <p
          role="alert"
          className="type-body-small text-status-danger [overflow-wrap:anywhere]"
        >
          {problem}
        </p>
      )}
    </div>
  );

  return (
    <div className="border-border-subtle bg-surface-raised rounded-large flex items-center gap-2 border p-2">
      <Popover open={panel} onOpenChange={setPanel}>
        <PopoverTrigger
          className={cx(
            'rounded-medium ui-hover:bg-surface-sunken group flex min-h-11 min-w-0 flex-1 items-center gap-3 p-2 text-start',
            focusRing,
          )}
        >
          <span className="bg-surface-sunken rounded-medium grid size-9 shrink-0 place-items-center">
            <Icon name="message-circle" size={20} />
          </span>
          <span className="type-label flex-1">{t('title')}</span>
          <span className="group-data-open:rotate-180">
            <Icon name="chevron-down" size={16} />
          </span>
        </PopoverTrigger>
        {!expanded && (
          <PopoverContent
            side="bottom"
            align="start"
            sideOffset={8}
            className="border-border-control bg-surface-raised text-text-primary rounded-large flex max-h-(--available-height) w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto overscroll-contain border p-4 shadow-xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <PopoverTitle className="type-title-sm">
                {t('title')}
              </PopoverTitle>
              <PopoverClose
                render={<IconButton icon="x" label={common('close')} />}
              />
            </div>
            {panel && content}
          </PopoverContent>
        )}
      </Popover>
      <Modal
        size="full"
        focusTitle
        open={expanded}
        onOpenChange={(open) => {
          if (open) setPanel(false);
          setExpanded(open);
        }}
        title={t('title')}
        trigger={<IconButton icon="arrow-up-right" label={t('expand')} />}
      >
        {expanded && content}
      </Modal>
    </div>
  );
}
