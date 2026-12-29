'use client';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { useTimeOfDayFormatter } from '@/components/formatting/Values';
import { useProfileValidationMessage } from '@/hooks/useProfileValidationMessage';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  useFieldArray,
  useWatch,
  Controller,
  useForm,
  type FieldErrors,
  type Resolver,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Textarea } from '@ui-sdk/react/textarea';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/context/globalContext';
import { useProfilePicturePreview } from '@/hooks/useProfilePicturePreview';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { isJsonEqual } from '@/lib/isJsonEqual';
import { hasProfileChanges } from '@/lib/profileForm';
import { draftOwner } from '@/lib/accountDrafts';
import {
  createProfileEditSchema,
  profileEditDefaults,
  profileEditContent,
} from '@/lib/profileEdit';
import { ProfileJsonLdEditor } from '@/components/atoms/ProfileJsonLdEditor';
import {
  mergeProfileMetadata,
  profileMetadataDocument,
  profileMetadataEnvelope,
  profileMetadataIssues,
} from '@/lib/profileMetadataMerge';
import type { ProfileEditInput } from '@/lib/profileEdit.types';
import { getProfileLimits, type ProfileLimits } from '@/lib/profileLimits';
import { profileValuesFromMetadata } from '@/lib/metadataProcessor';
import { downloadProfileDraft } from '@/lib/profileDraft';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { cx, inputBase } from '@/components/ui/classes';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';

function errorLinks(
  errors: FieldErrors<ProfileEditInput>,
  prefix = '',
): { id: string; message: string }[] {
  return Object.entries(errors).flatMap(([key, error]) => {
    if (!error || key === 'ref') return [];
    const id = prefix ? `${prefix}.${key}` : key;
    if (typeof error.message === 'string')
      return [{ id: id.replace(/\.root$/, ''), message: error.message }];
    return typeof error === 'object'
      ? errorLinks(error as FieldErrors<ProfileEditInput>, id)
      : [];
  });
}

export default function UpdateProfile() {
  const t = useTranslations('profileEdit');
  const {
    user: { dRepClaimInfo },
  } = useWallet();
  const draft = useProfileDraft(dRepClaimInfo.dRepIDToClaimBech32);
  const [limits, setLimits] = useState<ProfileLimits | null>(null);
  const [policyError, setPolicyError] = useState(false);
  const loadLimits = () => {
    setPolicyError(false);
    void getProfileLimits().then(setLimits, () => setPolicyError(true));
  };
  useEffect(() => {
    void getProfileLimits().then(setLimits, () => setPolicyError(true));
  }, []);
  if (policyError)
    return (
      <div className="gap-space-4 p-space-5 flex flex-col">
        <p role="alert">{t('policyError')}</p>
        <Button onClick={loadLimits}>{t('retry')}</Button>
      </div>
    );
  if (!draft.ready || !limits || !dRepClaimInfo.hasLoadedClaimMetadata)
    return (
      <p role="status" className="p-space-5">
        {t('loading')}
      </p>
    );
  return (
    <ProfileEditForm
      key={dRepClaimInfo.dRepIDToClaimBech32}
      limits={limits}
      draft={draft}
    />
  );
}

function ProfileEditForm({
  limits,
  draft,
}: {
  limits: ProfileLimits;
  draft: ReturnType<typeof useProfileDraft>;
}) {
  const {
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32,
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
      },
    },
  } = useWallet();
  const formatTime = useTimeOfDayFormatter();
  const currentLocale = useLocale();
  const validationMessage = useProfileValidationMessage();
  const t = useTranslations('profileEdit');
  const published = useMemo(
    () => profileValuesFromMetadata(dRepToBeClaimedJsonLd),
    [dRepToBeClaimedJsonLd],
  );
  const [initial] = useState(() =>
    profileEditDefaults(draft.draft?.values ?? published, draft.draft?.image),
  );
  const [restored, setRestored] = useState(!!draft.draft);
  const m = useTranslations('profileMetadata');
  const [bodyBase, setBodyBase] = useState(draft.draft?.values ?? published);
  const [sourceDocument, setSourceDocument] = useState(
    () =>
      draft.draft?.sourceDocument ??
      profileMetadataEnvelope(dRepToBeClaimedJsonLd ?? {}),
  );
  const [extraTexts, setExtraTexts] = useState<Record<string, string>>({});
  const [metadataDirty, setMetadataDirty] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);
  const [rawDirty, setRawDirty] = useState(false);
  const [metadataErrors, setMetadataErrors] = useState<string[]>([]);
  const rawTrigger = useRef<HTMLButtonElement>(null);

  const [discardOpen, setDiscardOpen] = useState(false);
  const [discardError, setDiscardError] = useState(false);
  const [imageError, setImageError] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.location.hash === '#advanced-metadata',
  );
  const [showSummary, setShowSummary] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const linksHeading = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  // Built once: the policy and the account's network are fixed for this mount.
  const schema = useMemo(
    () => createProfileEditSchema(limits, draftOwner()?.network ?? NaN),
    [limits],
  );
  const form = useForm<ProfileEditInput>({
    defaultValues: initial,
    resolver: zodResolver(schema) as Resolver<ProfileEditInput>,
    shouldFocusError: false,
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isDirty, isSubmitting },
  } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'references',
  });
  const { markSaved } = useUnsavedChanges({
    dirty: isDirty || metadataDirty || rawDirty,
    work: 'profile',
  });
  const { markUnsaved, markUnchanged } = draft;
  useEffect(() => {
    if (isDirty || metadataDirty || rawDirty) markUnsaved();
    else markUnchanged();
  }, [isDirty, metadataDirty, rawDirty, markUnsaved, markUnchanged]);
  useEffect(() => {
    if (window.location.hash === '#advanced-metadata') {
      document.getElementById('advanced-metadata')?.focus();
    }
    if (window.location.hash === '#profile-links') {
      linksHeading.current?.focus();
      linksHeading.current?.scrollIntoView({ block: 'start' });
    }
  }, []);
  useEffect(() => {
    if (!showSummary) return;
    summary.current?.focus();
  }, [showSummary]);
  const picture: unknown = useWatch({ control, name: 'profileUrl' });
  const preview = useProfilePicturePreview(picture);
  const content = (data: ProfileEditInput) =>
    profileEditContent(
      mergeProfileMetadata(
        bodyBase,
        Object.fromEntries(
          Object.entries(extraTexts).map(([key, value]) => [
            key,
            JSON.parse(value),
          ]),
        ),
      ),
      data,
    );
  const reviewPath = `/${currentLocale}/dreps/workflow/profile/update/step4`;
  const save = async (data: ProfileEditInput, review: boolean) => {
    if (imageError) {
      setShowSummary(true);
      return;
    }
    let next: ReturnType<typeof content>;
    try {
      next = content(data);
    } catch {
      setMetadataErrors([m('invalidExtra')]);
      setShowSummary(true);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    const issues = profileMetadataIssues(
      profileMetadataDocument(next.values, sourceDocument),
      limits,
      draftOwner()?.network ?? NaN,
    );
    if (issues.length) {
      setMetadataErrors(
        issues.map(
          (issue) =>
            `${issue.field}: ${validationMessage(issue.message, issue.line)}`,
        ),
      );
      setShowSummary(true);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    setMetadataErrors([]);
    if (
      !review &&
      !draft.draft &&
      !metadataDirty &&
      !hasProfileChanges(next, published)
    ) {
      reset(data);
      markSaved();
      draft.markUnchanged();
      return;
    }
    const result = await draft.save({
      ...next,
      sourceDocument,
      baseHash: draft.draft?.baseHash ?? dRepToBeClaimedJsonLdHash ?? null,
    });
    if (!result) return;
    setBodyBase(next.values);
    setExtraTexts({});
    setMetadataDirty(false);
    reset(data);
    markSaved();
    setShowSummary(false);
    setRestored(false);
    if (review) router.push(reviewPath);
  };
  const submit = (review: boolean) =>
    handleSubmit(
      (data) => save(data, review),
      (invalid) => {
        if (invalid.profileEmail || invalid.paymentAddress)
          setAdvancedOpen(true);
        setShowSummary(true);
        requestAnimationFrame(() => summary.current?.focus());
      },
    );
  const pickPicture = (file?: File) => {
    if (!file) return;
    const check = schema.shape.profileUrl.safeParse(file);
    if (!check.success) {
      setImageError(check.error.issues[0].message);
      return;
    }
    setImageError('');
    setValue('profileUrl', file, { shouldDirty: true, shouldValidate: true });
  };
  const discard = async () => {
    if (!(await draft.retire())) {
      setDiscardError(true);
      return;
    }
    setBodyBase(published);
    setSourceDocument(profileMetadataEnvelope(dRepToBeClaimedJsonLd ?? {}));
    setExtraTexts({});
    setMetadataDirty(false);
    setRawDirty(false);
    setMetadataErrors([]);
    reset(profileEditDefaults(published));
    markSaved();
    setRestored(false);
    setShowSummary(false);
    setImageError('');
    setDiscardError(false);
    setDiscardOpen(false);
  };
  const issues = errorLinks(errors).map((issue) => ({
    ...issue,
    message: validationMessage(issue.message),
  }));
  for (const message of metadataErrors)
    issues.push({ id: 'advanced-metadata', message });
  if (imageError)
    issues.push({ id: 'profileUrl', message: validationMessage(imageError) });
  const time = draft.savedAt ? formatTime(draft.savedAt) : '';
  const field = (
    name:
      | 'profileName'
      | 'profileEmail'
      | 'paymentAddress'
      | 'objectives'
      | 'motivations'
      | 'qualifications',
    label: string,
    multiline = false,
    description?: string,
  ) => {
    const error = errors[name]?.message
      ? validationMessage(errors[name].message)
      : '';
    return (
      <Field
        invalid={!!error}
        className="gap-space-2 flex min-w-0 flex-col"
        key={name}
      >
        <FieldLabel className="type-label text-text-primary">
          {label}
        </FieldLabel>
        {multiline ? (
          <Controller
            control={control}
            name={name}
            render={({ field: input }) => (
              <MarkdownEditor
                ref={input.ref}
                id={name}
                name={name}
                label={label}
                reader="anchor"
                compact
                value={String(input.value ?? '')}
                onValueChange={input.onChange}
                onBlur={input.onBlur}
                disabled={isSubmitting}
                aria-invalid={!!error || undefined}
                fieldDescription={cx(
                  description && `${name}-help`,
                  error && `${name}-problem`,
                )}
              />
            )}
          />
        ) : (
          <Input
            id={name}
            {...register(name)}
            required={name === 'profileName'}
            type={name === 'profileEmail' ? 'email' : 'text'}
            autoComplete={name === 'profileEmail' ? 'email' : 'off'}
            spellCheck={
              name === 'profileEmail' || name === 'paymentAddress'
                ? false
                : undefined
            }
            autoCapitalize={
              name === 'profileEmail' || name === 'paymentAddress'
                ? 'none'
                : undefined
            }
            className={`${inputBase} rounded-medium px-space-3`}
          />
        )}
        {description && (
          <FieldDescription className="type-caption text-text-secondary">
            <span id={`${name}-help`}>{description}</span>
          </FieldDescription>
        )}
        {error && (
          <FieldError match className="type-body-small text-status-danger">
            <span id={`${name}-problem`}>{error}</span>
          </FieldError>
        )}
      </Field>
    );
  };
  let draftStatus = t('noChanges');
  if (draft.savedAt) draftStatus = t('savedAt', { time });
  if (isDirty || metadataDirty || rawDirty) draftStatus = t('unsaved');
  if (draft.state === 'failed') draftStatus = t('saveFailed');
  return (
    <div className="text-text-primary gap-space-5 px-space-4 py-space-5 md:px-space-5 mx-auto flex w-full max-w-3xl min-w-0 flex-col">
      <header className="gap-space-2 flex min-w-0 flex-col">
        <h1 id="edit-profile-title" className="type-title-xl">
          {t('title')}
        </h1>
        <p className="type-body-small text-text-secondary break-all">
          {dRepIDToClaimBech32}
        </p>
        <p
          role="status"
          aria-label={t('draftStatus')}
          className="type-body-small"
        >
          {draftStatus}
        </p>
        {draft.state === 'failed' && (
          <div>
            <Button
              variant="text"
              onClick={() => downloadProfileDraft(content(getValues()).values)}
            >
              {t('download')}
            </Button>
          </div>
        )}
        <p className="type-caption text-text-secondary">{t('deviceNotice')}</p>
      </header>
      {restored && (
        <div className="border-border-subtle bg-surface-sunken rounded-large gap-space-3 p-space-4 flex flex-col border">
          <p>{t('restored', { time })}</p>
          <div>
            <Button variant="secondary" onClick={() => setDiscardOpen(true)}>
              {t('discardDraft')}
            </Button>
          </div>
        </div>
      )}
      {rawOpen && (
        <ProfileJsonLdEditor
          document={profileMetadataDocument(
            content(getValues()).values,
            sourceDocument,
          )}
          limits={limits}
          network={draftOwner()?.network ?? NaN}
          onDirty={() => setRawDirty(true)}
          onCancel={() => {
            setRawOpen(false);
            setRawDirty(false);
            requestAnimationFrame(() => rawTrigger.current?.focus());
          }}
          onApply={(next) => {
            const localImage = getValues('profileUrl');
            const keepLocalImage = isJsonEqual(
              next.body.image,
              content(getValues()).values.image,
            );
            setImageError('');
            setBodyBase(mergeProfileMetadata(next.body, {}));
            setSourceDocument(profileMetadataEnvelope(next));
            setExtraTexts({});
            setMetadataDirty(true);
            setRawDirty(false);
            setRawOpen(false);
            reset(
              profileEditDefaults(
                next.body,
                keepLocalImage && localImage instanceof Blob
                  ? localImage
                  : undefined,
              ),
            );
            setMetadataErrors([]);
            requestAnimationFrame(() => rawTrigger.current?.focus());
          }}
        />
      )}
      <form
        hidden={rawOpen}
        id="profile_form"
        aria-labelledby="edit-profile-title"
        noValidate
        onSubmit={(event) => void submit(true)(event)}
        className={rawOpen ? 'hidden' : 'gap-space-6 flex min-w-0 flex-col'}
      >
        {showSummary && issues.length > 0 && (
          <div
            ref={summary}
            role="alert"
            aria-labelledby="profile-errors-title"
            tabIndex={-1}
            className="border-status-danger rounded-large focus:outline-focus-ring p-space-4 border focus:outline-2 focus:outline-offset-2"
          >
            <h2 id="profile-errors-title" className="type-title-sm">
              {t('checkDetails')}
            </h2>
            <ul className="mt-space-3 space-y-space-2 ps-space-5 list-disc">
              {issues.map(({ id, message }) => (
                <li key={id}>
                  <a
                    className="text-action-primary underline"
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      if (
                        id === 'profileEmail' ||
                        id === 'paymentAddress' ||
                        id === 'advanced-metadata'
                      )
                        setAdvancedOpen(true);
                      requestAnimationFrame(() => {
                        const field = document.getElementById(id);
                        if (field)
                          liquidScrollTo(field, {
                            block: 'center',
                            focus: true,
                          });
                      });
                    }}
                  >
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        <fieldset
          disabled={isSubmitting}
          className="gap-space-5 flex min-w-0 flex-col"
        >
          <legend className="type-title-sm mb-space-5">{t('details')}</legend>
          {field(
            'profileName',
            t('name'),
            false,
            t('maxCharacters', { max: limits.nameCharacters }),
          )}
          <Field
            invalid={!!imageError || !!errors.profileUrl}
            className="gap-space-2 flex flex-col"
          >
            <FieldLabel className="type-label">{t('picture')}</FieldLabel>
            {preview && (
              <DRepAvatar
                size="preview"
                alt={t('pictureAlt')}
                {...(preview.startsWith('blob:')
                  ? { src: preview }
                  : { contentUrl: preview })}
              />
            )}
            <Input
              id="profileUrl"
              name="profilePicture"
              type="file"
              accept={limits.imageMimeTypes.join(',')}
              onChange={(event) => {
                pickPicture(event.target.files?.[0]);
                event.target.value = '';
              }}
              className={`${inputBase} rounded-medium px-space-3 py-space-2 h-auto`}
            />
            <FieldDescription className="type-caption text-text-secondary">
              {t('pictureHelp', { max: limits.imageBytes / 1_000_000 })}
            </FieldDescription>
            {(imageError || errors.profileUrl?.message) && (
              <FieldError match className="type-body-small text-status-danger">
                {validationMessage(
                  imageError || String(errors.profileUrl?.message),
                )}
              </FieldError>
            )}
          </Field>
          {field(
            'objectives',
            t('objectives'),
            true,
            t('maxCharacters', { max: limits.statementCharacters }),
          )}
          {field(
            'motivations',
            t('motivations'),
            true,
            t('maxCharacters', { max: limits.statementCharacters }),
          )}
          {field(
            'qualifications',
            t('qualifications'),
            true,
            t('maxCharacters', { max: limits.statementCharacters }),
          )}
          <details
            open={advancedOpen}
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
            id="advanced-metadata"
            tabIndex={-1}
            className="border-border-subtle rounded-large p-space-4 border"
          >
            <summary className="type-label cursor-pointer">
              {t('advanced')}
            </summary>
            <div className="mt-space-5 gap-space-5 flex flex-col">
              {field('profileEmail', t('email'), false, m('public'))}
              {field(
                'paymentAddress',
                t('payment'),
                false,
                `${t('paymentHelp')} ${m('public')}`,
              )}
              <p className="type-body-small text-text-secondary">
                {m('compatibility')}
              </p>
              {Object.entries(bodyBase)
                .filter(
                  ([key]) =>
                    ![
                      'givenName',
                      'email',
                      'paymentAddress',
                      'objectives',
                      'motivations',
                      'qualifications',
                      'references',
                      'image',
                    ].includes(key),
                )
                .map(([key, value], index) => (
                  <Field
                    key={key}
                    className="gap-space-2 flex min-w-0 flex-col"
                  >
                    <FieldLabel className="type-label break-all">
                      {m('extraLabel', { field: key })}
                    </FieldLabel>
                    <Textarea
                      id={`extra-${index}`}
                      name={`extra-${key}`}
                      spellCheck={false}
                      rows={4}
                      value={extraTexts[key] ?? JSON.stringify(value, null, 2)}
                      onChange={(event) => {
                        setExtraTexts((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }));
                        setMetadataDirty(true);
                      }}
                      className={`${inputBase} rounded-medium p-space-3 min-h-24 resize-y font-mono`}
                    />
                    <FieldDescription className="type-caption text-text-secondary">
                      {m('jsonValue')}
                    </FieldDescription>
                  </Field>
                ))}
              <Button
                ref={rawTrigger}
                variant="secondary"
                onClick={() => {
                  try {
                    content(getValues());
                    setRawOpen(true);
                  } catch {
                    setMetadataErrors([m('invalidExtra')]);
                    setShowSummary(true);
                  }
                }}
              >
                {m('editJson')}
              </Button>
            </div>
          </details>
        </fieldset>
        <section
          aria-labelledby="profile-links"
          className="gap-space-5 flex min-w-0 flex-col"
        >
          <h2
            ref={linksHeading}
            id="profile-links"
            tabIndex={-1}
            className="type-title-sm"
          >
            {t('links')}
          </h2>
          <p className="type-body-small text-text-secondary">
            {t('linksHelp', { max: limits.linksPerKind })}
          </p>
          {fields.map((row, index) => (
            <fieldset
              disabled={isSubmitting}
              key={row.id}
              className="border-border-subtle rounded-large gap-space-4 p-space-4 flex min-w-0 flex-col border"
            >
              <legend className="type-label px-space-1">
                {t('linkNumber', { number: index + 1 })}
              </legend>
              {(['label', 'uri'] as const).map((key) => (
                <Field
                  key={key}
                  invalid={!!errors.references?.[index]?.[key]}
                  className="gap-space-2 flex min-w-0 flex-col"
                >
                  <FieldLabel className="type-label">
                    {t(key === 'label' ? 'linkLabel' : 'linkUrl', {
                      number: index + 1,
                    })}
                  </FieldLabel>
                  <Input
                    {...register(`references.${index}.${key}`)}
                    id={`references.${index}.${key}`}
                    type="text"
                    inputMode={key === 'uri' ? 'url' : undefined}
                    spellCheck={key === 'uri' ? false : undefined}
                    autoCapitalize={key === 'uri' ? 'none' : undefined}
                    className={`${inputBase} rounded-medium px-space-3`}
                  />
                  {errors.references?.[index]?.[key]?.message && (
                    <FieldError
                      match
                      className="type-body-small text-status-danger"
                    >
                      {validationMessage(errors.references[index][key].message)}
                    </FieldError>
                  )}
                </Field>
              ))}
              <div>
                <Button variant="text" onClick={() => remove(index)}>
                  {t('removeLink', { number: index + 1 })}
                </Button>
              </div>
            </fieldset>
          ))}
          {errors.references?.root?.message && (
            <p id="references" tabIndex={-1} className="text-status-danger">
              {validationMessage(errors.references.root.message)}
            </p>
          )}
          <div>
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => append({ label: '', uri: '' })}
            >
              {t('addLink')}
            </Button>
          </div>
        </section>
        <div className="border-border-subtle gap-space-3 pt-space-5 flex flex-col border-t md:flex-row">
          <OnlineButton
            type="submit"
            pending={isSubmitting}
            pendingLabel={t('saving')}
          >
            {t('review')}
          </OnlineButton>
          <Button
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => void submit(false)()}
          >
            {t('save')}
          </Button>
          <Button
            variant="text"
            disabled={isSubmitting}
            onClick={() =>
              router.push(
                `/${currentLocale}/dreps/${encodeURIComponent(dRepIDToClaimBech32)}`,
              )
            }
          >
            {t('cancel')}
          </Button>
        </div>
      </form>
      <Modal
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title={t('discardTitle')}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDiscardOpen(false)}>
              {t('keepDraft')}
            </Button>
            <Button onClick={discard}>{t('confirmDiscard')}</Button>
          </>
        }
      >
        <p>{t('discardBody')}</p>
        {discardError && <p role="alert">{t('discardFailed')}</p>}
      </Modal>
    </div>
  );
}
