'use client';
import { useEffect, useRef, useState } from 'react';
import { Controller, useController, useForm } from 'react-hook-form';
import { useLocale, useTranslations } from 'next-intl';
import {
  Field as UiField,
  FieldLabel,
  FieldError,
  FieldDescription,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Field } from '@/components/ui/Field';
import { Checkbox } from '@/components/ui/Checkbox';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { inputBase } from '@/components/ui/classes';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { claimInputSchema, type OwnClaim } from '@/lib/entityClaim';
import {
  issueClaimCode,
  submitClaim,
  ClaimRequestError,
} from '@/services/requests/entityClaims';

type Draft = {
  name: string;
  role: string;
  email: string;
  publishedCodeUrl: string;
  note: string;
  authorised: boolean;
  code: string;
  stage: 'form' | 'review';
};
const initial: Draft = {
  name: '',
  role: '',
  email: '',
  publishedCodeUrl: '',
  note: '',
  authorised: false,
  code: '',
  stage: 'form',
};
// Attributes of the single-line inputs, in form order.
const inputs = {
  name: { type: 'text', maxLength: 200, autoComplete: 'name' },
  role: { type: 'text', maxLength: 200, autoComplete: 'off' },
  email: { type: 'email', maxLength: 254, autoComplete: 'email' },
  publishedCodeUrl: { type: 'url', maxLength: 2000, autoComplete: 'off' },
} as const;
const fields = [
  'name',
  'role',
  'email',
  'publishedCodeUrl',
  'note',
  'authorised',
  'code',
] as const;
export function EntityClaimForm({
  slug,
  name,
  domain,
  address,
  onSent,
}: {
  slug: string;
  name: string;
  domain: string | null;
  address: string;
  onSent: (claim: OwnClaim) => void;
}) {
  const t = useTranslations('entityClaim');
  const locale = useLocale();
  const {
    control,
    watch,
    reset,
    getValues,
    formState: { isDirty },
  } = useForm<Draft>({ defaultValues: initial });
  const clearDraft = useAccountFormDraft(`entity-claim:${slug}`, watch, reset);
  const { markSaved } = useUnsavedChanges({ dirty: isDirty, work: 'profile' });
  const stage = useController({ control, name: 'stage' }).field;
  const code = useController({ control, name: 'code' }).field;
  const values = watch();
  const [errors, setErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState(false);
  const [codeReady, setCodeReady] = useState(false);
  const expiry = useRef(0);
  const formAccess = useRef({ getValues, changeStage: stage.onChange });
  formAccess.current = { getValues, changeStage: stage.onChange };
  const [attempt, setAttempt] = useState(0);
  const [codeAttempt, setCodeAttempt] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const active = useRef(true);
  const codeChange = useRef(code.onChange);
  codeChange.current = code.onChange;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    issueClaimCode(slug)
      .then((result) => {
        if (current) {
          const previous = formAccess.current.getValues('code');
          if (previous && previous !== result.code)
            formAccess.current.changeStage('form');
          expiry.current = Date.parse(result.expiresAt);
          codeChange.current(result.code);
          setCodeReady(true);
          setFailure('');
        }
      })
      .catch((error) => {
        if (current)
          setFailure(
            error instanceof ClaimRequestError && error.status === 429
              ? 'rate'
              : 'codeFailed',
          );
      });
    return () => {
      current = false;
    };
  }, [slug, codeAttempt]);
  useEffect(() => {
    if (attempt) summary.current?.focus();
  }, [attempt]);
  useEffect(() => {
    if (stage.value === 'review') heading.current?.focus();
  }, [stage.value]);
  function validate() {
    if (Date.now() >= expiry.current) {
      setCodeReady(false);
      setFailure('codeExpired');
      stage.onChange('form');
      setAttempt((x) => x + 1);
      return null;
    }
    const parsed = claimInputSchema(domain).safeParse(getValues());
    if (!parsed.success) {
      setErrors([
        ...new Set(parsed.error.issues.map((issue) => String(issue.path[0]))),
      ]);
      stage.onChange('form');
      setAttempt((x) => x + 1);
      return null;
    }
    setErrors([]);
    return parsed.data;
  }
  async function send() {
    if (busy.current || !codeReady) return;
    const parsed = validate();
    if (!parsed) return;
    busy.current = true;
    setPending(true);
    setFailure('');
    try {
      const result = await submitClaim(slug, parsed, locale);
      if (active.current) {
        clearDraft();
        markSaved();
        onSent(result);
      }
    } catch (error) {
      if (active.current) {
        setFailure(
          error instanceof ClaimRequestError && error.status === 429
            ? 'rate'
            : 'failed',
        );
        if (error instanceof ClaimRequestError && error.fields.length) {
          setErrors(error.fields);
          stage.onChange('form');
        }
        setAttempt((x) => x + 1);
      }
    } finally {
      busy.current = false;
      if (active.current) setPending(false);
    }
  }
  const review = stage.value === 'review';
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (review) void send();
        else if (validate()) stage.onChange('review');
      }}
      className="gap-space-6 flex min-w-0 flex-col"
    >
      <ol className="type-label gap-space-4 flex flex-wrap">
        <li aria-current={!review ? 'step' : undefined}>{t('step1')}</li>
        <li aria-current={review ? 'step' : undefined}>{t('step2')}</li>
      </ol>
      <h2 ref={heading} tabIndex={-1} className="type-title-md">
        {t(review ? 'review' : 'yourClaim')}
      </h2>
      {(errors.length > 0 || failure) && (
        <div ref={summary} tabIndex={-1}>
          <Alert
            kind="danger"
            title={t(errors.length ? 'errors' : 'failedTitle')}
          >
            {t(failure || 'errorsBody')}
          </Alert>
        </div>
      )}
      {!codeReady && failure && (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => setCodeAttempt((x) => x + 1)}
        >
          {t('retryCode')}
        </Button>
      )}
      {review ? (
        <>
          <p className="type-body">{t('private')}</p>
          <dl className="gap-space-4 flex flex-col wrap-anywhere">
            {fields.map((key) => (
              <div key={key}>
                <dt className="type-label">{t(key)}</dt>
                <dd className="type-body whitespace-pre-wrap" translate="no">
                  {key === 'authorised'
                    ? t('statement', { name })
                    : String(values[key] || t('none'))}
                </dd>
              </div>
            ))}
            <div>
              <dt className="type-label">{t('account')}</dt>
              <dd className="type-body" translate="no">
                {address}
              </dd>
            </div>
          </dl>
          <div className="gap-space-3 flex flex-wrap">
            <OnlineButton
              type="submit"
              disabled={!codeReady}
              pending={pending}
              pendingLabel={t('sending')}
              data-agent-confirm={t('send')}
            >
              {t('send')}
            </OnlineButton>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => stage.onChange('form')}
            >
              {t('back')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="gap-space-2 flex flex-col">
            <p className="type-label">{t('code')}</p>
            <code className="type-body wrap-anywhere" translate="no">
              {codeReady ? code.value : t('loadingCode')}
            </code>
            <p className="type-body-small text-text-secondary">
              {t('codeHint')}
            </p>
          </div>
          {(Object.keys(inputs) as (keyof typeof inputs)[]).map((key) => (
            <Controller
              key={key}
              control={control}
              name={key}
              render={({ field }) => (
                <Field
                  name={key}
                  label={t(key)}
                  required
                  {...inputs[key]}
                  value={field.value}
                  onValueChange={(value) => {
                    field.onChange(value);
                    setErrors((previous) =>
                      previous.filter((item) => item !== key),
                    );
                  }}
                  description={
                    key === 'email' &&
                    (domain ? t('emailHint', { domain }) : t('noDomain'))
                  }
                  error={errors.includes(key) ? t(`${key}Error`) : undefined}
                />
              )}
            />
          ))}
          <Controller
            control={control}
            name="note"
            render={({ field }) => (
              <UiField
                name="note"
                invalid={errors.includes('note') || undefined}
              >
                <FieldLabel className="type-label">{t('note')}</FieldLabel>
                <Textarea
                  name="note"
                  value={field.value}
                  onValueChange={(value) => {
                    field.onChange(value);
                    setErrors((previous) =>
                      previous.filter((item) => item !== 'note'),
                    );
                  }}
                  required={!domain}
                  rows={5}
                  maxLength={5000}
                  className={`${inputBase} rounded-medium px-space-3 py-space-2 h-auto min-h-32`}
                />
                <FieldDescription>
                  {t(domain ? 'noteHint' : 'noDomain')}
                </FieldDescription>
                {errors.includes('note') && (
                  <FieldError match>{t('noteError')}</FieldError>
                )}
              </UiField>
            )}
          />
          <UiField
            name="authorised"
            invalid={errors.includes('authorised') || undefined}
          >
            <Controller
              control={control}
              name="authorised"
              render={({ field }) => (
                <Checkbox
                  name="authorised"
                  label={t('statement', { name })}
                  checked={field.value}
                  onCheckedChange={(value) => {
                    field.onChange(value);
                    setErrors((previous) =>
                      previous.filter((item) => item !== 'authorised'),
                    );
                  }}
                />
              )}
            />
            {errors.includes('authorised') && (
              <FieldError match>{t('authorisedError')}</FieldError>
            )}
          </UiField>
          <p className="type-body-small">{t('required')}</p>
          <div>
            <OnlineButton type="submit" disabled={!codeReady}>
              {t('continue')}
            </OnlineButton>
          </div>
        </>
      )}
    </form>
  );
}
