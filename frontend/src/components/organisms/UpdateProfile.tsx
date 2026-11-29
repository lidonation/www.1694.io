'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  useFieldArray,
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
import { useProfileDraft } from '@/hooks/useProfileDraft';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { hasProfileChanges } from '@/lib/profileForm';
import { draftOwner } from '@/lib/accountDrafts';
import {
  createProfileEditSchema,
  profileEditDefaults,
  profileEditContent,
} from '@/lib/profileEdit';
import type { ProfileEditInput } from '@/lib/profileEdit.types';
import { getProfileLimits, type ProfileLimits } from '@/lib/profileLimits';
import { profileValuesFromMetadata } from '@/lib/metadataProcessor';
import {
  downloadProfileDraft,
  PROFILE_DRAFT_SAVE_FAILED,
} from '@/lib/profileDraft';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { inputBase } from '@/components/ui/classes';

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
      <div className="flex flex-col gap-4 p-6">
        <p role="alert">Cannot load profile limits. Please try again.</p>
        <Button onClick={loadLimits}>Try again</Button>
      </div>
    );
  if (!draft.ready || !limits || !dRepClaimInfo.hasLoadedClaimMetadata)
    return (
      <p role="status" className="p-6">
        Loading profile details…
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
    currentLocale,
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32,
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
      },
    },
  } = useWallet();
  const published = useMemo(
    () => profileValuesFromMetadata(dRepToBeClaimedJsonLd),
    [dRepToBeClaimedJsonLd],
  );
  const [initial] = useState(() =>
    profileEditDefaults(draft.draft?.values ?? published, draft.draft?.image),
  );
  const [restored, setRestored] = useState(!!draft.draft);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discardError, setDiscardError] = useState(false);
  const [imageError, setImageError] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const linksHeading = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const form = useForm<ProfileEditInput>({
    defaultValues: initial,
    resolver: zodResolver(
      createProfileEditSchema(limits, draftOwner()?.network ?? NaN),
    ) as Resolver<ProfileEditInput>,
    shouldFocusError: false,
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    getValues,
    formState: { errors, isDirty, isSubmitting },
  } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'references',
  });
  const { markSaved } = useUnsavedChanges({ dirty: isDirty, work: 'profile' });
  useEffect(() => {
    if (isDirty) draft.markUnsaved();
    else draft.markUnchanged();
  }, [isDirty, draft.markUnsaved, draft.markUnchanged]);
  useEffect(() => {
    if (window.location.hash === '#profile-links') {
      linksHeading.current?.focus();
      linksHeading.current?.scrollIntoView({ block: 'start' });
    }
  }, []);
  useEffect(() => {
    if (!showSummary) return;
    summary.current?.focus();
  }, [showSummary]);
  const picture: unknown = watch('profileUrl');
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (picture instanceof Blob) {
      const url = URL.createObjectURL(picture);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(typeof picture === 'string' ? picture : '');
  }, [picture]);
  const content = (data: ProfileEditInput) =>
    profileEditContent(draft.draft?.values ?? published, data);
  const save = async (data: ProfileEditInput, review: boolean) => {
    if (imageError) {
      setShowSummary(true);
      return;
    }
    if (!draft.draft && !hasProfileChanges(content(data), published)) {
      reset(data);
      markSaved();
      draft.markUnchanged();
      if (review)
        router.push(`/${currentLocale}/dreps/workflow/profile/update/step4`);
      return;
    }
    const result = await draft.save({
      ...content(data),
      baseHash: draft.draft?.baseHash ?? dRepToBeClaimedJsonLdHash ?? null,
    });
    if (!result) return;
    reset(data);
    markSaved();
    setShowSummary(false);
    setRestored(false);
    if (review)
      router.push(`/${currentLocale}/dreps/workflow/profile/update/step4`);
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
    const check = createProfileEditSchema(
      limits,
      draftOwner()?.network ?? NaN,
    ).shape.profileUrl.safeParse(file);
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
    reset(profileEditDefaults(published));
    markSaved();
    setRestored(false);
    setShowSummary(false);
    setImageError('');
    setDiscardError(false);
    setDiscardOpen(false);
  };
  const issues = errorLinks(errors);
  if (imageError) issues.push({ id: 'profileUrl', message: imageError });
  const time = draft.savedAt
    ? new Intl.DateTimeFormat(currentLocale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(draft.savedAt)
    : '';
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
    const error = errors[name]?.message;
    return (
      <Field
        invalid={!!error}
        className="flex min-w-0 flex-col gap-2"
        key={name}
      >
        <FieldLabel className="type-label text-text-primary">
          {label}
        </FieldLabel>
        {multiline ? (
          <Textarea
            id={name}
            {...register(name)}
            rows={5}
            className={`${inputBase} rounded-medium h-auto min-h-32 resize-y px-3 py-2`}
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
            className={`${inputBase} rounded-medium px-3`}
          />
        )}
        {description && (
          <FieldDescription className="type-caption text-text-secondary">
            {description}
          </FieldDescription>
        )}
        {error && (
          <FieldError match className="type-body-small text-status-danger">
            {error}
          </FieldError>
        )}
      </Field>
    );
  };
  return (
    <div className="text-text-primary mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex min-w-0 flex-col gap-2">
        <h1 id="edit-profile-title" className="type-title-xl">
          Edit profile
        </h1>
        <p className="type-body-small text-text-secondary break-all">
          {dRepIDToClaimBech32}
        </p>
        <p role="status" aria-label="Draft status" className="type-body-small">
          {draft.state === 'failed'
            ? PROFILE_DRAFT_SAVE_FAILED
            : isDirty
              ? 'Unsaved changes'
              : draft.savedAt
                ? `Saved at ${time}`
                : 'No unsaved changes'}
        </p>
        {draft.state === 'failed' && (
          <div>
            <Button
              variant="text"
              onClick={() => downloadProfileDraft(content(getValues()).values)}
            >
              Download these values as a file
            </Button>
          </div>
        )}
        <p className="type-caption text-text-secondary">
          A draft is kept on this browser only. It is not a backup, and clearing
          browser data removes it.
        </p>
      </header>
      {restored && (
        <div className="border-border-subtle bg-surface-sunken rounded-large flex flex-col gap-3 border p-4">
          <p>Draft restored, saved at {time}.</p>
          <div>
            <Button variant="secondary" onClick={() => setDiscardOpen(true)}>
              Discard draft
            </Button>
          </div>
        </div>
      )}
      <form
        id="profile_form"
        aria-labelledby="edit-profile-title"
        noValidate
        onSubmit={submit(true)}
        className="flex min-w-0 flex-col gap-8"
      >
        {showSummary && issues.length > 0 && (
          <div
            ref={summary}
            role="alert"
            aria-labelledby="profile-errors-title"
            tabIndex={-1}
            className="border-status-danger rounded-large focus:outline-focus-ring border p-4 focus:outline-2 focus:outline-offset-2"
          >
            <h2 id="profile-errors-title" className="type-title-sm">
              Check your details
            </h2>
            <ul className="mt-3 list-disc space-y-2 ps-5">
              {issues.map(({ id, message }) => (
                <li key={id}>
                  <a
                    className="text-action-primary underline"
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      if (id === 'profileEmail' || id === 'paymentAddress')
                        setAdvancedOpen(true);
                      requestAnimationFrame(() =>
                        document.getElementById(id)?.focus(),
                      );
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
          className="flex min-w-0 flex-col gap-5"
        >
          <legend className="type-title-sm mb-5">Details</legend>
          {field(
            'profileName',
            'Name (required)',
            false,
            `Up to ${limits.nameCharacters} characters`,
          )}
          <Field
            invalid={!!imageError || !!errors.profileUrl}
            className="flex flex-col gap-2"
          >
            <FieldLabel className="type-label">Picture (optional)</FieldLabel>
            {preview && (
              <img
                src={preview}
                alt="Selected profile picture"
                className="h-24 w-24 rounded-full object-cover"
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
              className={`${inputBase} rounded-medium h-auto px-3 py-2`}
            />
            <FieldDescription className="type-caption text-text-secondary">
              JPG or PNG, up to {limits.imageBytes / 1_000_000} MB. Choosing a
              picture uploads nothing.
            </FieldDescription>
            {(imageError || errors.profileUrl?.message) && (
              <FieldError match className="type-body-small text-status-danger">
                {imageError || String(errors.profileUrl?.message)}
              </FieldError>
            )}
          </Field>
          {field(
            'objectives',
            'Objectives (optional)',
            true,
            `Up to ${limits.statementCharacters} characters`,
          )}
          {field(
            'motivations',
            'Motivations (optional)',
            true,
            `Up to ${limits.statementCharacters} characters`,
          )}
          {field(
            'qualifications',
            'Qualifications (optional)',
            true,
            `Up to ${limits.statementCharacters} characters`,
          )}
          <details
            open={advancedOpen}
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
            className="border-border-subtle rounded-large border p-4"
          >
            <summary className="type-label cursor-pointer">Advanced</summary>
            <div className="mt-5 flex flex-col gap-5">
              {field('profileEmail', 'Email (optional)')}
              {field(
                'paymentAddress',
                'Payment address (optional)',
                false,
                'A receiving address for the current network. Leave empty if you do not want to publish one.',
              )}
            </div>
          </details>
        </fieldset>
        <section
          aria-labelledby="profile-links"
          className="flex min-w-0 flex-col gap-5"
        >
          <h2
            ref={linksHeading}
            id="profile-links"
            tabIndex={-1}
            className="type-title-sm"
          >
            Links
          </h2>
          <p className="type-body-small text-text-secondary">
            Add up to {limits.linksPerKind} links using https:// or ipfs://.
            Links may share a label.
          </p>
          {fields.map((row, index) => (
            <fieldset
              disabled={isSubmitting}
              key={row.id}
              className="border-border-subtle rounded-large flex min-w-0 flex-col gap-4 border p-4"
            >
              <legend className="type-label px-1">Link {index + 1}</legend>
              {(['label', 'uri'] as const).map((key) => (
                <Field
                  key={key}
                  invalid={!!errors.references?.[index]?.[key]}
                  className="flex min-w-0 flex-col gap-2"
                >
                  <FieldLabel className="type-label">
                    Link {index + 1} {key === 'label' ? 'label' : 'URL'}
                  </FieldLabel>
                  <Input
                    {...register(`references.${index}.${key}`)}
                    id={`references.${index}.${key}`}
                    type="text"
                    inputMode={key === 'uri' ? 'url' : undefined}
                    spellCheck={key === 'uri' ? false : undefined}
                    autoCapitalize={key === 'uri' ? 'none' : undefined}
                    className={`${inputBase} rounded-medium px-3`}
                  />
                  {errors.references?.[index]?.[key]?.message && (
                    <FieldError
                      match
                      className="type-body-small text-status-danger"
                    >
                      {errors.references[index][key].message}
                    </FieldError>
                  )}
                </Field>
              ))}
              <div>
                <Button variant="text" onClick={() => remove(index)}>
                  Remove link {index + 1}
                </Button>
              </div>
            </fieldset>
          ))}
          {errors.references?.root?.message && (
            <p id="references" tabIndex={-1} className="text-status-danger">
              {errors.references.root.message}
            </p>
          )}
          <div>
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => append({ label: '', uri: '' })}
            >
              Add link
            </Button>
          </div>
        </section>
        <div className="border-border-subtle flex flex-col gap-3 border-t pt-6 md:flex-row">
          <Button type="submit" pending={isSubmitting} pendingLabel="Saving…">
            Review changes
          </Button>
          <Button
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => void submit(false)()}
          >
            Save draft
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
            Cancel
          </Button>
        </div>
      </form>
      <Modal
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard this draft?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDiscardOpen(false)}>
              Keep draft
            </Button>
            <Button onClick={discard}>Discard saved draft</Button>
          </>
        }
      >
        <p>
          This removes this browser’s draft and returns to your published
          profile. It does not change anything published.
        </p>
        {discardError && (
          <p role="alert">
            The draft could not be discarded. Please try again.
          </p>
        )}
      </Modal>
    </div>
  );
}
