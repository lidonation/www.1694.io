'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { focusRing } from '@/components/ui/classes';
import {
  responseStatus,
  type Choice,
  type QueueAction,
} from '@/services/requests/votingCenter';
import {
  getDrepReply,
  removeDrepReply,
  replyLimit,
  writeDrepReply,
} from '@/services/requests/votingCenterReplies';
import { votingCenterKey } from './useVotingCenter';

type Mode = 'post' | 'edit' | 'remove';

function inputError(text: string) {
  if (text.length > replyLimit) return 'tooLong';
  if (!text.trim()) return 'blank';
  if (text.includes('\0')) return 'invalid';
}

export function DrepReply({
  action,
  credential,
  signals,
  vote,
}: {
  action: string;
  credential: string;
  signals?: QueueAction['signals'];
  vote?: Choice;
}) {
  const t = useTranslations('votingCenter.reply');
  const choice = useTranslations('votingCenter.choice');
  const client = useQueryClient();
  const key = votingCenterKey(credential, 'reply', action);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getDrepReply(action, credential, signal),
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const [dialog, setDialog] = useState<{ mode: Mode; id?: string }>();
  const [text, setText] = useState('');
  const [error, setError] = useState<
    'blank' | 'tooLong' | 'invalid' | 'failed'
  >();
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState<Mode>();
  const [stale, setStale] = useState<Mode>();
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef(false);
  const lead = signals && !signals.tooClose ? signals.lead : null;
  const different = vote && lead && vote !== lead;
  const reply = query.isSuccess ? query.data.reply : null;
  const open = (mode: Mode) => {
    setText(mode === 'edit' ? (reply?.text ?? '') : '');
    setError(undefined);
    setDone(undefined);
    setStale(undefined);
    setDialog({ mode, id: reply?.id });
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog || pending.current) return;
    if (dialog.mode !== 'remove') {
      const validation = inputError(text);
      if (validation) {
        setError(validation);
        field.current?.focus();
        return;
      }
    }
    pending.current = true;
    setWorking(true);
    setError(undefined);
    try {
      if (dialog.mode === 'remove') {
        if (!dialog.id) return;
        await removeDrepReply(action, credential, dialog.id);
        client.setQueryData(key, { reply: null });
      } else {
        const saved = await writeDrepReply(action, credential, text, dialog.id);
        client.setQueryData(key, { reply: saved });
      }
      setDone(dialog.mode);
      setDialog(undefined);
    } catch (failure) {
      const status = responseStatus(failure);
      if (status === 404 || status === 409) {
        setStale(dialog.mode);
        setDialog(undefined);
        await query.refetch();
      } else {
        setError('failed');
      }
    } finally {
      pending.current = false;
      setWorking(false);
    }
  };

  // Closed actions pass no vote: without a reply there is nothing to show or do.
  if (query.isSuccess && !reply && !vote && !done && !stale) return null;
  const mode = dialog?.mode ?? 'post';
  const showError = error && error !== 'failed';
  return (
    <div className="border-border-subtle gap-space-3 pt-space-4 flex min-w-0 flex-col items-start border-t">
      <h3 ref={heading} tabIndex={-1} className="type-title-sm">
        {t('heading')}
      </h3>
      {query.isPending && <p role="status">{t('loading')}</p>}
      {query.isError && (
        <>
          <p role="alert">{t('loadError')}</p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </>
      )}
      {reply && (
        <p className="type-body-small wrap-anywhere whitespace-pre-wrap">
          {reply.text}
        </p>
      )}
      {query.isSuccess && !reply && different && (
        <p className="type-body-small">{t('different')}</p>
      )}
      {query.isSuccess && (reply || vote) && (
        <div className="gap-space-2 flex flex-wrap">
          <Button
            variant="secondary"
            onClick={() => open(reply ? 'edit' : 'post')}
          >
            {t(reply ? 'edit' : 'write')}
          </Button>
          {reply && (
            <Button variant="text" onClick={() => open('remove')}>
              {t('remove')}
            </Button>
          )}
        </div>
      )}
      {stale && <p role="alert">{t(`${stale}Error`)}</p>}
      {done && <p role="status">{t(`${done}Done`)}</p>}
      <Modal
        open={Boolean(dialog)}
        onOpenChange={(next) => {
          if (!next && !pending.current) setDialog(undefined);
        }}
        title={t(mode === 'post' ? 'write' : mode)}
        dismissible={!working}
        finalFocus={() => heading.current}
        hideCloseButton={working}
        size="rationale"
      >
        <form
          className="gap-space-4 flex flex-col"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          {mode === 'remove' ? (
            <p>{t('removeConfirm')}</p>
          ) : (
            <>
              {signals && lead && vote && (
                <p>
                  {t('context', {
                    vote: choice(vote),
                    lead: choice(lead),
                    count: signals[lead],
                    total: signals.count,
                  })}
                </p>
              )}
              <Field
                invalid={showError ? true : undefined}
                className="gap-space-2 flex flex-col"
              >
                <FieldLabel className="type-label">{t('label')}</FieldLabel>
                <Textarea
                  ref={field}
                  required
                  rows={5}
                  maxLength={replyLimit}
                  readOnly={working}
                  value={text}
                  onValueChange={(next) => {
                    setText(next);
                    setError(undefined);
                  }}
                  className={`type-body bg-surface-raised border-border-control rounded-medium p-space-3 w-full resize-y border ${focusRing}`}
                />
                <FieldDescription className="type-caption text-text-secondary">
                  {t('count', { count: text.length, limit: replyLimit })} ·{' '}
                  {t('privacy')}
                </FieldDescription>
                {showError && (
                  <FieldError match className="text-status-danger">
                    {t(error)}
                  </FieldError>
                )}
              </Field>
            </>
          )}
          {error === 'failed' && (
            <Alert kind="danger" title={t(`${mode}Error`)}>
              {t('tryAgain')}
            </Alert>
          )}
          <div className="gap-space-2 flex flex-wrap">
            <OnlineButton type="submit" pending={working}>
              {t(mode === 'edit' ? 'save' : mode)}
            </OnlineButton>
            <Button
              type="button"
              variant="secondary"
              disabled={working}
              onClick={() => setDialog(undefined)}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
