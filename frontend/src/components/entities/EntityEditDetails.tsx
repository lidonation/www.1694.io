'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Field as UiField,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import {
  Skeleton,
  LoadingPlaceholder,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { inputBase } from '@/components/ui/classes';
import { useProfilePicturePreview } from '@/hooks/useProfilePicturePreview';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import {
  detailLength,
  detailLogo,
  detailStates,
  detailText,
  detailsFormValues,
  detailsPatch,
  entityDetailLimits,
  hasDetailChanges,
  immediateDetailFields,
  logoIssue,
  reviewedDetailFields,
  saveOutcome,
  validateDetails,
  type DetailError,
  type DetailErrors,
  type DetailState,
  type EntityDetailField,
  type EntityDetails,
  type EntityDetailsForm,
  type EntityTextField,
  type SaveOutcome,
} from '@/lib/entityDetails';
import type { EntityProfile } from '@/lib/entityProfile';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import {
  entityLogoSource,
  getEntityDetails,
  saveEntityDetails,
} from '@/services/requests/entityDetails';
import { EntityProfileHeader } from './EntityProfile';
import { EntityManagers } from './EntityManagers';
import { EntityTile } from './EntityTile';
import { useEntityDate } from './useEntityDate';

type Result =
  | { kind: 'saved'; outcome: SaveOutcome }
  | { kind: 'failed' }
  | { kind: 'unchanged' };

/** The manager's Edit details tab (spec 17 §11.1). */
export function EntityEditDetails({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityProfile');
  return (
    <article className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('directory'), href: entityDirectoryPath },
          { label: profile.identity.name.value },
        ]}
      />
      <EntityProfileHeader profile={profile} />
      <EditDetails profile={profile} />
      <EntityManagers profile={profile} />
    </article>
  );
}

function EditDetails({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityEdit');
  const client = useQueryClient();
  const [result, setResult] = useState<Result | null>(null);
  const key = ['entity-details', profile.slug];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getEntityDetails(profile.slug, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (query.isPending)
    return (
      <LoadingPlaceholder label={t('loading')}>
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </LoadingPlaceholder>
    );
  // A failed re-read after saving keeps the form and its result on screen.
  if (!query.data)
    return (
      <StatePanel
        title={t('loadFailedTitle')}
        headingLevel={2}
        actions={[
          {
            variant: 'secondary',
            onClick: () => void query.refetch(),
            children: t('retry'),
          },
        ]}
      >
        {t('loadFailedBody')}
      </StatePanel>
    );
  return (
    <DetailsForm
      key={query.dataUpdatedAt}
      slug={profile.slug}
      name={profile.identity.name.value}
      details={query.data}
      result={result}
      onResult={setResult}
      onSaved={async () => {
        await Promise.all([
          query.refetch(),
          client.invalidateQueries({
            queryKey: ['entity-profile', profile.slug],
          }),
        ]);
      }}
    />
  );
}

const describedError = (error: DetailError, field: EntityDetailField) =>
  error === 'host' ? `host.${field}` : error;

function DetailsForm({
  slug,
  name,
  details,
  result,
  onResult,
  onSaved,
}: {
  slug: string;
  name: string;
  details: EntityDetails;
  result: Result | null;
  onResult: (result: Result | null) => void;
  onSaved: () => Promise<unknown>;
}) {
  const t = useTranslations('entityEdit');
  const tab = useTranslations('entityOwnership');
  const date = useEntityDate();
  const locale = useLocale();
  const states = detailStates(details);
  const [baseline, setBaseline] = useState(() => detailsFormValues(states));
  const [form, setForm] = useState<EntityDetailsForm>(baseline);
  const [errors, setErrors] = useState<DetailErrors>({});
  const [logoProblem, setLogoProblem] = useState<DetailError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const resultBox = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const picked = useRef<File | null>(null);
  const dirty = hasDetailChanges(form, baseline);
  useUnsavedChanges({ dirty, work: 'profile' });
  useEffect(() => {
    if (attempt) summary.current?.focus();
  }, [attempt]);
  useEffect(() => {
    if (result) resultBox.current?.focus();
  }, [result]);

  const update = (field: EntityTextField, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };
  const list = (fields: EntityDetailField[], words: 'fields' | 'inSentence') =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      fields.map((field) => t(`${words}.${field}`)),
    );

  async function pickLogo(file: File | undefined) {
    setErrors(({ logo: _, ...rest }) => rest);
    if (!file) return;
    picked.current = file;
    setForm((previous) => ({ ...previous, logo: file }));
    setLogoProblem(null);
    const problem = await logoIssue(file);
    if (picked.current === file) setLogoProblem(problem);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    onResult(null);
    inFlight.current = true;
    // Checked again here: Save can come before the check started on choosing the file.
    const logo = form.logo !== baseline.logo ? form.logo : null;
    const problem = logo ? await logoIssue(logo) : null;
    inFlight.current = false;
    const found = validateDetails({ ...form, logo }, baseline, problem);
    if (Object.keys(found).length) {
      setErrors(found);
      setAttempt((previous) => previous + 1);
      return;
    }
    setErrors({});
    const patch = detailsPatch(form, baseline);
    if (!logo && !Object.keys(patch).length) {
      onResult({ kind: 'unchanged' });
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      const saved = await saveEntityDetails(slug, patch, logo);
      if (saved.status === 'saved') {
        setBaseline(form);
        onResult({
          kind: 'saved',
          outcome: saveOutcome(patch, !!logo, states),
        });
        await onSaved();
      } else if (saved.status === 'invalid') {
        setErrors(saved.errors);
        setAttempt((previous) => previous + 1);
      } else onResult({ kind: 'failed' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function discard() {
    setForm(baseline);
    setErrors({});
    setLogoProblem(null);
    picked.current = null;
    onResult(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  const error = (field: EntityDetailField) => {
    let live: DetailError | null = null;
    if (
      field === 'description' &&
      detailLength(form.description) > entityDetailLimits.description
    )
      live = 'tooLong';
    if (field === 'logo' && form.logo) live = logoProblem;
    const problem = errors[field] ?? live;
    if (!problem) return undefined;
    const max =
      field === 'name' || field === 'description'
        ? entityDetailLimits[field]
        : entityDetailLimits.link;
    return t(`errors.${describedError(problem, field)}`, {
      count: detailLength(field === 'logo' ? '' : form[field]),
      max,
    });
  };

  const status = (field: EntityDetailField, state: DetailState): ReactNode => {
    if (state.pending)
      return (
        <span className="gap-space-1 flex flex-col" data-detail-waiting={field}>
          <span className="type-body-small text-status-warning font-semibold">
            {t('waitingSince', { date: date(state.pending.submittedAt) })}
          </span>
          <span className="type-body-small text-text-secondary">
            {publicValue(field, state.pending.oldValue)}
          </span>
        </span>
      );
    if (state.declined?.decidedAt)
      return (
        <span
          className="gap-space-1 flex flex-col"
          data-detail-declined={field}
        >
          <span className="type-body-small text-text-secondary">
            {t('declined', { date: date(state.declined.decidedAt) })}
          </span>
          <span
            className="type-body-small whitespace-pre-wrap"
            translate="no"
            lang="und"
          >
            {state.declined.reason}
          </span>
        </span>
      );
    return null;
  };
  const publicValue = (field: EntityDetailField, value: unknown) => {
    if (field === 'logo')
      return t(detailLogo(value) ? 'publicLogo' : 'publicInitials');
    const text = detailText(value);
    return text ? (
      <>
        {t('publicSees')}{' '}
        <span translate="no" lang="und" className="wrap-anywhere">
          {text}
        </span>
      </>
    ) : (
      t('publicSeesNothing')
    );
  };

  const errorCount = Object.keys(errors).length;
  const textField = (field: Exclude<EntityTextField, 'description'>) => (
    <div key={field} className="gap-space-2 flex flex-col">
      <Field
        label={t(`fields.${field}`)}
        name={field}
        type={field === 'name' ? 'text' : 'url'}
        inputMode={field === 'name' ? undefined : 'url'}
        autoComplete={field === 'name' ? 'organization' : 'url'}
        spellCheck={field === 'name'}
        value={form[field]}
        disabled={pending}
        translate="no"
        onValueChange={(value) => update(field, value)}
        error={error(field)}
      />
      {status(field, states[field])}
    </div>
  );
  const resultAlert = () => {
    if (!result) return null;
    if (result.kind === 'failed')
      return (
        <Alert kind="danger" title={t('failedTitle')}>
          {t('failedBody')}
        </Alert>
      );
    if (result.kind === 'unchanged')
      return (
        <Alert kind="info" title={t('noChangesTitle')}>
          {t('noChangesBody')}
        </Alert>
      );
    const { shown, waiting, withdrawn } = result.outcome;
    return (
      <Alert kind="success" title={t('savedTitle')}>
        {[
          shown.length
            ? t('savedShown', {
                count: shown.length,
                fields: list(shown, 'fields'),
              })
            : '',
          waiting.length
            ? t('savedWaiting', {
                count: waiting.length,
                fields: list(waiting, 'inSentence'),
              })
            : '',
          withdrawn.length
            ? t('savedWithdrawn', {
                count: withdrawn.length,
                fields: list(withdrawn, 'inSentence'),
              })
            : '',
        ]
          .filter(Boolean)
          .join(' ')}
      </Alert>
    );
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={tab('edit')}
      data-entity-edit
      className="gap-space-6 flex max-w-[40rem] min-w-0 flex-col"
    >
      <p className="type-body text-text-secondary">{t('intro')}</p>
      {errorCount ? (
        <div ref={summary} tabIndex={-1} data-entity-edit-errors>
          <Alert kind="danger" title={t('errorsTitle', { count: errorCount })}>
            {t('errorsBody')}
          </Alert>
        </div>
      ) : null}
      {result ? (
        <div
          ref={resultBox}
          tabIndex={-1}
          data-entity-edit-result={result.kind}
        >
          {resultAlert()}
        </div>
      ) : null}
      <Group
        id="reviewed"
        title={t('reviewed.title')}
        body={t('reviewed.body')}
      >
        {textField('name')}
        <LogoField
          name={name}
          state={states.logo}
          file={form.logo}
          rights={form.logoRights}
          disabled={pending}
          inputRef={fileInput}
          error={error('logo')}
          status={status('logo', states.logo)}
          onPick={pickLogo}
          onRights={(checked) => {
            setForm((previous) => ({ ...previous, logoRights: checked }));
            if (checked && errors.logo === 'logoRights')
              setErrors(({ logo: _, ...rest }) => rest);
          }}
        />
        {reviewedDetailFields
          .filter((field) => field === 'website')
          .map((field) => textField(field))}
      </Group>
      <Group
        id="immediate"
        title={t('immediate.title')}
        body={t('immediate.body')}
      >
        <Description
          value={form.description}
          disabled={pending}
          error={error('description')}
          onChange={(value) => update('description', value)}
        />
        {immediateDetailFields
          .filter(
            (field): field is 'x' | 'github' | 'cardano_forum' =>
              field !== 'description',
          )
          .map((field) => textField(field))}
      </Group>
      <div className="gap-space-3 flex flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center">
        <OnlineButton
          type="submit"
          pending={pending}
          pendingLabel={t('saving')}
          data-agent-confirm={t('save')}
        >
          {t('save')}
        </OnlineButton>
        {!pending ? (
          <Button
            variant="secondary"
            type="button"
            onClick={discard}
            disabled={!dirty}
          >
            {t('discard')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function Group({
  id,
  title,
  body,
  children,
}: {
  id: string;
  title: string;
  body: string;
  children: ReactNode;
}) {
  const heading = `entity-edit-${id}`;
  return (
    <section
      aria-labelledby={heading}
      className="gap-space-5 flex flex-col"
      data-entity-edit-group={id}
    >
      <div className="gap-space-1 flex flex-col">
        <h2 id={heading} className="type-title-md">
          {title}
        </h2>
        <p className="type-body-small text-text-secondary">{body}</p>
      </div>
      {children}
    </section>
  );
}

function Description({
  value,
  disabled,
  error,
  onChange,
}: {
  value: string;
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('entityEdit');
  const count = detailLength(value);
  const max = entityDetailLimits.description;
  const [announced, setAnnounced] = useState(count);
  useEffect(() => {
    // Announce the count once typing pauses, not on every key.
    const timer = window.setTimeout(() => setAnnounced(count), 700);
    return () => window.clearTimeout(timer);
  }, [count]);
  return (
    <UiField
      name="description"
      invalid={error ? true : undefined}
      disabled={disabled}
      className="gap-space-2 flex flex-col"
    >
      <FieldLabel className="type-label text-text-primary">
        {t('fields.description')}
      </FieldLabel>
      <Textarea
        name="description"
        rows={5}
        value={value}
        translate="no"
        onValueChange={onChange}
        className={`${inputBase} rounded-medium px-space-3 py-space-2 h-auto min-h-32 resize-y`}
      />
      <FieldDescription className="type-body-small text-text-secondary gap-space-2 flex flex-wrap justify-between">
        <span>{t('descriptionHint', { max })}</span>
        <span
          aria-hidden="true"
          data-description-count
          className={
            count > max ? 'text-status-danger font-semibold' : undefined
          }
        >
          {t('count', { count, max })}
        </span>
      </FieldDescription>
      <span
        className="sr-only"
        aria-live="polite"
        data-description-announcement
      >
        {t('count', { count: announced, max })}
      </span>
      {error ? (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      ) : null}
    </UiField>
  );
}

function LogoField({
  name,
  state,
  file,
  rights,
  disabled,
  inputRef,
  error,
  status,
  onPick,
  onRights,
}: {
  name: string;
  state: DetailState;
  file: File | null;
  rights: boolean;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  error?: string;
  status: ReactNode;
  onPick: (file: File | undefined) => void;
  onRights: (checked: boolean) => void;
}) {
  const t = useTranslations('entityEdit');
  const label = useId();
  const errorId = useId();
  const current = detailLogo(state.pending?.newValue ?? state.published);
  const preview = useProfilePicturePreview(
    file ?? (current ? entityLogoSource(current.light) : ''),
  );
  return (
    <div
      role="group"
      aria-labelledby={label}
      className="gap-space-2 flex flex-col"
      data-invalid={error ? '' : undefined}
    >
      <span id={label} className="type-label text-text-primary">
        {t('fields.logo')}
      </span>
      <div className="gap-space-4 flex flex-wrap items-center">
        <EntityTile key={preview} name={name} logoUrl={preview || null} />
        <input
          ref={inputRef}
          type="file"
          accept="image/png"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          disabled={disabled}
          onChange={(event) => onPick(event.target.files?.[0])}
          data-entity-logo-input
        />
        <Button
          variant="secondary"
          type="button"
          disabled={disabled}
          aria-describedby={error ? errorId : undefined}
          onClick={() => inputRef.current?.click()}
        >
          {t('chooseFile')}
        </Button>
        {file ? (
          <span
            className="type-body-small text-text-secondary wrap-anywhere"
            translate="no"
          >
            {t('chosen', { file: file.name })}
          </span>
        ) : null}
      </div>
      <p className="type-body-small text-text-secondary">{t('logoHint')}</p>
      {status}
      <Checkbox
        name="logoRights"
        label={t('rights')}
        checked={rights}
        disabled={disabled}
        onCheckedChange={onRights}
      />
      {error ? (
        <p
          id={errorId}
          className="type-body-small text-status-danger"
          data-logo-error
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
