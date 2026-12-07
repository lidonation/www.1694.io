'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field as UiField, FieldLabel, FieldError } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { inputBase } from '@/components/ui/classes';
import { ReviewError } from '@/services/requests/reviewer';
import {
  submitTieRequest,
  tieInputSchema,
  type PendingTie,
} from '@/services/requests/actionTies';

type Draft = { actionId: string; statement: string; evidenceUrl: string };
export function EntityTieRequest({
  slug,
  name,
  onClose,
  onSent,
  finalFocus,
}: {
  slug: string;
  name: string;
  onClose: () => void;
  onSent: (receipt: PendingTie) => void;
  finalFocus?: () => HTMLElement | null;
}) {
  const t = useTranslations('entityTies');
  const [draft, setDraft] = useState<Draft>({
    actionId: '',
    statement: '',
    evidenceUrl: '',
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState<
    'notFound' | 'conflict' | 'failed' | null
  >(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (failure || errors.length || sent) notice.current?.focus();
  }, [failure, errors, sent]);
  function update(field: keyof Draft, value: string) {
    setDraft((old) => ({ ...old, [field]: value }));
    if (field === 'actionId' && failure === 'notFound') setFailure(null);
    setErrors((old) => old.filter((key) => key !== field));
  }
  async function send() {
    if (busy.current) return;
    const parsed = tieInputSchema.safeParse({
      ...draft,
      evidenceUrl: draft.evidenceUrl.trim() || undefined,
    });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((issue) => String(issue.path[0])));
      return;
    }
    busy.current = true;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    setErrors([]);
    try {
      const receipt = await submitTieRequest(
        slug,
        parsed.data,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setSent(true);
      onSent(receipt);
    } catch (error) {
      if (!controller.signal.aborted)
        setFailure(
          error instanceof ReviewError && error.status === 404
            ? 'notFound'
            : error instanceof ReviewError && error.status === 409
              ? 'conflict'
              : 'failed',
        );
    } finally {
      busy.current = false;
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }
  const error = (field: keyof Draft) =>
    errors.includes(field) ? t(`${field}Error`) : undefined;
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy.current) onClose();
      }}
      finalFocus={finalFocus}
      title={t('title')}
      size="preferences"
      focusTitle
      largeTargets
      dismissible={!pending}
      hideCloseButton={pending}
      actions={
        sent ? (
          <Button onClick={onClose}>{t('done')}</Button>
        ) : (
          <>
            <Button
              type="submit"
              form="entity-tie-request"
              pending={pending}
              pendingLabel={t('sending')}
            >
              {t('send')}
            </Button>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              {t('cancel')}
            </Button>
          </>
        )
      }
    >
      <div className="gap-space-4 flex min-w-0 flex-col wrap-anywhere">
        {(sent || failure || errors.length > 0) && (
          <div ref={notice} tabIndex={-1} className="outline-none">
            <Alert
              kind={sent ? 'success' : 'danger'}
              title={t(
                sent
                  ? 'sent'
                  : failure === 'failed'
                    ? 'failedTitle'
                    : failure === 'conflict'
                      ? 'conflictTitle'
                      : failure === 'notFound'
                        ? 'notFoundTitle'
                        : 'checkTitle',
              )}
            >
              {t(
                sent
                  ? 'sentBody'
                  : failure === 'notFound'
                    ? 'actionIdError'
                    : failure === 'conflict'
                      ? 'conflictBody'
                      : failure === 'failed'
                        ? 'failedBody'
                        : 'checkBody',
                { entity: name },
              )}
            </Alert>
          </div>
        )}
        {!sent && (
          <>
            <p>{t('intro', { entity: name })}</p>
            <form
              id="entity-tie-request"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
              className="gap-space-4 flex min-w-0 flex-col"
            >
              <Field
                label={t('actionId')}
                name="actionId"
                value={draft.actionId}
                onValueChange={(value) => update('actionId', value)}
                required
                maxLength={2000}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={pending}
                error={
                  error('actionId') ||
                  (failure === 'notFound' ? t('actionIdError') : undefined)
                }
              />
              <UiField
                invalid={errors.includes('statement') ? true : undefined}
                disabled={pending}
                className="flex flex-col gap-1.5"
              >
                <FieldLabel className="type-label">
                  {t('statement', { entity: name })}
                </FieldLabel>
                <Textarea
                  name="statement"
                  value={draft.statement}
                  onValueChange={(value) => update('statement', value)}
                  required
                  maxLength={5000}
                  rows={4}
                  className={`${inputBase} rounded-medium h-auto min-h-28 resize-y px-3 py-2`}
                />
                {error('statement') && (
                  <FieldError
                    match
                    className="type-body-small text-status-danger"
                  >
                    {error('statement')}
                  </FieldError>
                )}
              </UiField>
              <Field
                label={t('evidenceUrl')}
                name="evidenceUrl"
                type="url"
                maxLength={2000}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={draft.evidenceUrl}
                onValueChange={(value) => update('evidenceUrl', value)}
                disabled={pending}
                error={error('evidenceUrl')}
                description="https://"
              />
            </form>
            <section className="bg-surface-sunken rounded-medium gap-space-2 p-space-3 flex flex-col">
              <h3 className="type-label">{t('writes')}</h3>
              <h4 className="type-caption-strong">{t('record')}</h4>
              <p>{t('recordBody')}</p>
              <h4 className="type-caption-strong">{t('told')}</h4>
              <p>{t('toldBody')}</p>
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}
