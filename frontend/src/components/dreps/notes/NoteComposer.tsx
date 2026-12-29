'use client';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { useEffect, useRef, useState } from 'react';
import { useForm, type PathValue } from 'react-hook-form';
import { useTranslations, useFormatter } from 'next-intl';
import { Input } from '@ui-sdk/react/input';
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { useRouter } from '@/navigation';
import { postUpdateDRepNote } from '@/services/requests/postUpdateDRepNote';
import type { EditableNote } from '@/services/requests/getEditableNote';
import {
  keepNoteSaveReceipt,
  clearNoteSaveReceipt,
  responseCount,
  editValues,
} from '@/lib/noteEdit';
import { DeleteNote } from './DeleteNote';
import { NoteWidenDialog } from './NoteWidenDialog';
import { useSearchParams } from 'next/navigation';
import { usePostNewNoteMutation } from '@/hooks/usePostNewNoteMutation';
import { useWideLayout } from '@/hooks/useWideLayout';
import { useNoteDraft } from '@/hooks/useNoteDraft';
import { NoteDraftStatus } from './NoteDraftStatus';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { sessionGeneration } from '@/auth/sessionState';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { Modal } from '@/components/ui/Modal';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { Link } from '@/components/ui/Link';
import { cx, focusRing, inputBase } from '@/components/ui/classes';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import type { MarkdownEditorHandle } from '@/components/editor/MarkdownEditor.types';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { isAxiosError } from 'axios';
import axiosInstance from '@/services/axiosInstance';
import { urls } from '@/constants';
import {
  fileProblem,
  noteUploadKinds,
  normaliseTag,
  notePayload,
  validNoteLink,
  withPublishDeadline,
  restoredNoteRequest,
} from '@/lib/noteComposer';
import {
  emptyNote,
  NOTE_LIMITS,
  NOTE_PUBLISH_TIMEOUT,
  NOTE_SHARING,
  type NoteComposerValues,
  type NoteSharing,
} from '@/lib/noteComposer.types';
import { keepNotePublishReceipt } from '@/lib/notePublishReceipt';
import type { CreateNoteInput, UpdateNoteInput } from '@/models/note';
import {
  UPLOAD_MIMES,
  UPLOAD_MAX_BYTES,
  UPLOAD_DEFAULT_API_ORIGIN,
  isUploadAddress,
  type UploadReceipt,
} from '../../../../../backend/src/attachment/upload-contract';

type UploadJob = {
  id: string;
  file: File;
  progress: number;
  error?: string;
  controller: AbortController;
};
type PendingWrite = {
  note: CreateNoteInput | UpdateNoteInput;
  values: NoteComposerValues;
};
const fieldIds = {
  postTitle: 'note-title',
  postText: 'note-text',
  postTag: 'note-tags',
  postVisibility: 'note-sharing',
  links: 'note-links',
  uploads: 'note-files',
} as const;
type ErrorField = keyof typeof fieldIds;
/** Wider audiences rank higher; a lower rank on edit narrows who can read. */
const SHARING_REACH: Record<NoteSharing, number> = {
  everyone: 2,
  delegators: 1,
  myself: 0,
};

export function NoteComposer({
  targetId,
  siteProfileId,
  edit,
}: {
  targetId: string;
  siteProfileId?: number;
  edit?: EditableNote;
}) {
  const wide = useWideLayout();
  const format = useFormatter();
  const date = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'long', timeZone: 'UTC' });
  const search = useSearchParams();
  const [confirmSharing, setConfirmSharing] = useState(false);
  const [conflict, setConflict] = useState(false);
  const version = useRef(edit?.version);
  const sharingChoice = useRef<HTMLDivElement>(null);
  const noteHref = edit
    ? `/dreps/${encodeURIComponent(targetId)}/notes/${edit.id}`
    : `/dreps/${encodeURIComponent(targetId)}/notes`;

  const t = useTranslations('noteComposer');
  const responseT = useTranslations('noteResponses');
  const {
    register,
    watch,
    getValues,
    setValue,
    reset,
    setError,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm<NoteComposerValues>({
    defaultValues: edit ? editValues(edit) : emptyNote,
  });
  const values = watch();
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const activeUploads = useRef(new Map<string, AbortController>());
  const noteText = useRef<MarkdownEditorHandle>(null);
  // Uploads chosen in the text itself, which go in at the cursor when ready.
  const imagesForText = useRef(new Set<string>());
  const [tagText, setTagText] = useState('');
  const [addingLink, setAddingLink] = useState(false);
  const linkTrigger = useRef<HTMLButtonElement>(null);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [tab, setTab] = useState('write');
  const [busy, setBusy] = useState(false);
  // 'uncertain': no answer, so the same request is replayed; 'rejected': the
  // server answered with a client error, so the work is editable again.
  const [failed, setFailed] = useState<'uncertain' | 'rejected' | null>(null);
  const [summaryFocus, setSummaryFocus] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const gate = useRef(false);
  const mounted = useRef(true);
  const pending = useRef<PendingWrite | null>(null);
  const generation = useRef(sessionGeneration());
  const requestKeys = useAccountDraftKey();
  const requestKey = edit ? null : requestKeys(`note-request:${targetId}`);
  const mutation = usePostNewNoteMutation();
  const router = useRouter();
  const { addSuccessAlert } = useGlobalNotifications();
  const [seed] = useState(() => (edit ? editValues(edit) : emptyNote));
  const draft = useNoteDraft({
    drepId: targetId,
    noteId: edit ? String(edit.id) : undefined,
    form: { watch, reset, getValues },
    seed,
    baseVersion: edit ? () => version.current ?? null : undefined,
  });
  const { restoredBaseVersion } = draft;
  useEffect(() => {
    // A restored edit draft saves against the version it was written on, so
    // a stale draft gets a conflict instead of overwriting newer changes.
    if (edit && restoredBaseVersion !== null)
      version.current = restoredBaseVersion;
  }, [edit, restoredBaseVersion]);
  const { markSaved } = useUnsavedChanges({
    dirty: isDirty || jobs.length > 0 || !!tagText || !!linkText || !!linkUrl,
    noteDraft: () => {
      const details = draft.leaveDetails();
      // Unfinished uploads and unadded tag/link text are never stored.
      const pendingInput =
        jobs.length > 0 || !!tagText || !!linkText || !!linkUrl;
      return { ...details, saved: details.saved && !pendingInput };
    },
  });
  useEffect(() => {
    mounted.current = true;
    if (!edit && requestKey) {
      try {
        const stored = restoredNoteRequest(
          JSON.parse(sessionStorage.getItem(requestKey) || 'null'),
        );
        if (stored) {
          pending.current = stored;
          reset(stored.values, { keepDefaultValues: true });
          setFailed('uncertain');
        }
      } catch {
        /* A malformed receipt must not prevent writing. */
      }
    }
    const uploads = activeUploads.current;
    return () => {
      mounted.current = false;
      for (const controller of uploads.values()) controller.abort();
      uploads.clear();
    };
  }, [requestKey, reset, edit]);
  useEffect(() => {
    if (edit && search.get('focus') === 'sharing')
      sharingChoice.current?.focus();
  }, [edit, search]);
  useEffect(() => {
    if (summaryFocus) summary.current?.focus();
  }, [summaryFocus]);
  const current = () =>
    mounted.current && generation.current === sessionGeneration();
  const change = <K extends keyof NoteComposerValues>(
    name: K,
    value: NoteComposerValues[K],
  ) => {
    setValue(name, value as PathValue<NoteComposerValues, K>, {
      shouldDirty: true,
    });
    // The draft hook saves change events, including programmatic UI SDK edits.
    void register(name).onChange({ type: 'change', target: { name, value } });
  };
  const problem = (field: ErrorField, message: string) =>
    setError(field, { type: 'manual', message });
  const validateText = (field: 'postTitle' | 'postText') => {
    const data = getValues();
    const text = field === 'postTitle' ? data.postTitle.trim() : data.postText;
    let message = '';
    if (
      field === 'postTitle' &&
      (text.length < NOTE_LIMITS.titleMin || text.length > NOTE_LIMITS.titleMax)
    )
      message = t('titleError');
    if (field === 'postText' && text.length < NOTE_LIMITS.textMin)
      message = t('noteShort', { count: text.length });
    if (field === 'postText' && text.length > NOTE_LIMITS.textMax)
      message = t('noteLong');
    if (message) problem(field, message);
    else clearErrors(field);
    return !message;
  };
  const leaveField = (field: 'postTitle' | 'postText') => {
    if (errors[field]) validateText(field);
  };
  const forgetRequest = () => {
    pending.current = null;
    try {
      if (requestKey) sessionStorage.removeItem(requestKey);
    } catch {
      /* Editing remains available without storage. */
    }
  };
  const publish = async (confirmed = false) => {
    if (gate.current || conflict || !draft.ready) return;
    if (!pending.current) {
      const validTitle = validateText('postTitle');
      const validText = validateText('postText');
      const filesBlocked = jobs.length > 0;
      if (filesBlocked)
        problem(
          'uploads',
          jobs.some((job) => !job.error)
            ? t('waiting')
            : jobs
                .map((job) => job.error)
                .filter(Boolean)
                .join(' '),
        );
      if (
        !validTitle ||
        !validText ||
        filesBlocked ||
        errors.links ||
        errors.postTag
      ) {
        setSummaryFocus((n) => n + 1);
        return;
      }
      if (addingLink && (linkText || linkUrl)) {
        problem('links', t('linkError'));
        setSummaryFocus((n) => n + 1);
        return;
      }
      if (tagText.trim()) {
        problem('postTag', t('tagHint'));
        setSummaryFocus((n) => n + 1);
        return;
      }
      if (
        edit?.visibility === 'delegators' &&
        getValues('postVisibility') === 'everyone' &&
        !confirmed
      ) {
        setConfirmSharing(true);
        return;
      }
      pending.current = {
        values: getValues(),
        note: {
          ...notePayload(getValues()),
          ...(edit
            ? { version: version.current! }
            : { idempotencyKey: crypto.randomUUID() }),
        },
      };
      try {
        if (!edit && requestKey)
          sessionStorage.setItem(requestKey, JSON.stringify(pending.current));
      } catch {
        /* The same mounted form still retains its retry key. */
      }
    }
    gate.current = true;
    setBusy(true);
    setFailed(null);
    try {
      const response: {
        noteAdded?: number | string;
        id?: number;
        version?: number;
      } = await withPublishDeadline(
        edit
          ? postUpdateDRepNote(edit.id, pending.current.note as UpdateNoteInput)
          : mutation.mutateAsync({
              note: {
                ...(pending.current.note as CreateNoteInput),
                profile: targetId,
              },
            }),
        NOTE_PUBLISH_TIMEOUT,
      );
      if (!current()) return;
      const savedId = edit ? response.id : response.noteAdded;
      if (
        !savedId ||
        !/^\d+$/.test(String(savedId)) ||
        (edit &&
          (savedId !== edit.id ||
            !Number.isInteger(response.version) ||
            response.version! <= version.current!))
      )
        throw new Error('Uncertain publish response');
      const sharing = pending.current.note.visibility as NoteSharing;
      const firstPublication =
        !!edit && !edit.publishedAt && sharing !== 'myself';
      if (edit) {
        version.current = response.version;
        if (firstPublication) {
          clearNoteSaveReceipt(String(savedId));
          keepNotePublishReceipt(String(savedId), sharing);
        } else keepNoteSaveReceipt(String(savedId));
      } else keepNotePublishReceipt(String(savedId), sharing);
      forgetRequest();
      markSaved();
      reset(getValues());
      await draft.clear();
      setJobs([]);
      setTagText('');
      setLinkText('');
      setLinkUrl('');
      let successTitle = sharing === 'myself' ? 'savedTitle' : 'publishedTitle';
      if (edit)
        successTitle = firstPublication ? 'publishedTitle' : 'changesSaved';
      addSuccessAlert(t(successTitle));
      router.push(`/dreps/${encodeURIComponent(targetId)}/notes/${savedId}`);
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      // A 401 is a known rejection, even when it unmounted this editor.
      if (status === 401) forgetRequest();
      if (!current()) return;
      if (
        edit &&
        (status === 404 ||
          (status === 409 &&
            !(error as { response?: { data?: { field?: string } } }).response
              ?.data?.field))
      ) {
        forgetRequest();
        setConfirmSharing(false);
        setConflict(true);
      } else if (
        status === 409 &&
        (error as { response?: { data?: { field?: string } } }).response?.data
          ?.field === 'title'
      ) {
        forgetRequest();
        problem('postTitle', t('titleTaken'));
        setSummaryFocus((n) => n + 1);
      } else if (status && status >= 400 && status < 500 && status !== 408) {
        forgetRequest();
        setFailed('rejected');
      } else {
        setFailed('uncertain');
        if (edit) forgetRequest();
      }
    } finally {
      if (edit && mounted.current) setConfirmSharing(false);
      // Release the guard whenever the form is still on screen; a stale
      // session must not leave it permanently locked.
      if (mounted.current) {
        gate.current = false;
        setBusy(false);
      }
    }
  };
  const upload = async (file: File, id = crypto.randomUUID()) => {
    const controller = new AbortController();
    activeUploads.current.set(id, controller);
    setJobs((previous) => [
      ...previous.filter((job) => job.id !== id),
      { id, file, progress: 0, controller },
    ]);
    try {
      const issue = fileProblem(file);
      if (issue)
        throw new Error(
          t(issue === 'type' ? 'fileType' : 'fileSize', {
            name: file.name,
            size: (file.size / 1_000_000).toFixed(1),
            types: noteUploadKinds,
            limit: UPLOAD_MAX_BYTES / 1_000_000,
          }),
        );
      const body = new FormData();
      body.append('attachment', file);
      body.append('parentEntity', edit || !siteProfileId ? 'note' : 'drep');
      if (edit || siteProfileId)
        body.append('parentId', String(edit ? edit.id : siteProfileId));
      const { data } = await axiosInstance.post<UploadReceipt>(
        '/attachments/add',
        body,
        {
          signal: controller.signal,
          onUploadProgress: (event) => {
            if (current())
              setJobs((previous) =>
                previous.map((job) =>
                  job.id === id
                    ? {
                        ...job,
                        progress: Math.min(
                          99,
                          Math.round(
                            (event.loaded / (event.total || file.size || 1)) *
                              100,
                          ),
                        ),
                      }
                    : job,
                ),
              );
          },
        },
      );
      if (!current() || controller.signal.aborted) return;
      if (
        !Number.isSafeInteger(data.id) ||
        data.id <= 0 ||
        !isUploadAddress(
          data.url,
          urls.baseServerUrl || UPLOAD_DEFAULT_API_ORIGIN,
        ) ||
        !(UPLOAD_MIMES as readonly string[]).includes(data.mediaType)
      )
        throw new Error('Invalid upload receipt');
      change('uploads', [...getValues('uploads'), data]);
      if (imagesForText.current.delete(id))
        noteText.current?.insertImage(data.url);
      setJobs((previous) => previous.filter((job) => job.id !== id));
      clearErrors('uploads');
    } catch (error: unknown) {
      if (!current() || controller.signal.aborted) return;
      let message = t('fileFailed', { name: file.name });
      if (fileProblem(file)) message = (error as Error).message;
      else if (isAxiosError(error) && error.response?.status === 429)
        message = responseT('imageQuota');
      setJobs((previous) =>
        previous.map((job) =>
          job.id === id ? { ...job, error: message } : job,
        ),
      );
    } finally {
      activeUploads.current.delete(id);
    }
  };
  const attach = (files: readonly File[], inText = false) => {
    if (
      getValues('uploads').length + jobs.length + files.length >
      NOTE_LIMITS.items
    ) {
      problem('uploads', t('fileLimit'));
      return;
    }
    for (const file of files) {
      const id = crypto.randomUUID();
      if (inText) imagesForText.current.add(id);
      void upload(file, id);
    }
  };
  const removeJob = (job: UploadJob) => {
    job.controller.abort();
    activeUploads.current.delete(job.id);
    setJobs((previous) => previous.filter((other) => other.id !== job.id));
    clearErrors('uploads');
  };
  const addTag = () => {
    const tag = normaliseTag(tagText);
    const tags = getValues('postTag');
    if (!tag) return;
    if (
      tag.length > NOTE_LIMITS.tagMax ||
      tag.includes(',') ||
      tags.length >= NOTE_LIMITS.items
    ) {
      problem('postTag', t('tagError'));
      return;
    }
    if (!tags.some((other) => other.toLowerCase() === tag.toLowerCase()))
      change('postTag', [...tags, tag]);
    setTagText('');
    clearErrors('postTag');
  };
  const addLink = () => {
    const link = { text: linkText.trim(), url: linkUrl.trim() };
    const full = getValues('links').length >= NOTE_LIMITS.items;
    if (full || !validNoteLink(link)) {
      problem('links', t(full ? 'linkLimit' : 'linkError'));
      return;
    }
    change('links', [...getValues('links'), link]);
    setLinkText('');
    setLinkUrl('');
    setAddingLink(false);
    clearErrors('links');
  };
  const locked = !draft.ready || busy || conflict || !!pending.current;
  const errorFields = (Object.keys(fieldIds) as ErrorField[]).filter(
    (field) => errors[field],
  );
  const errorLine = (field: ErrorField) =>
    errors[field] ? (
      <p
        id={`${fieldIds[field]}-error`}
        className="type-body-small text-status-danger"
      >
        {String(errors[field]?.message)}
      </p>
    ) : null;
  let actionLabel = t('publish');
  if (values.postVisibility === 'myself') actionLabel = t('privateSave');
  if (edit)
    actionLabel = t(
      values.postVisibility === 'myself' ? 'savePrivate' : 'saveChanges',
    );
  if (failed) actionLabel = t('retry');
  let statusMessage = 'privateStatus';
  if (edit?.publishedAt)
    statusMessage = edit.editedAt ? 'publishedEdited' : 'publishedStatus';
  let failureMessage = failed === 'rejected' ? 'rejected' : 'failure';
  if (edit) failureMessage = 'saveFailure';
  const noteField = register('postText', {
    onBlur: () => leaveField('postText'),
  });
  const textInput = (
    <MarkdownEditor
      ref={noteText}
      id={fieldIds.postText}
      label={t('note')}
      reader="site"
      name={noteField.name}
      required
      disabled={locked}
      onBlur={(event) => void noteField.onBlur(event)}
      value={values.postText}
      onValueChange={(value) => change('postText', value)}
      onImages={(files) => attach(files, true)}
      aria-label={t('note')}
      aria-invalid={!!errors.postText}
      aria-describedby={cx('note-hint', errors.postText && 'note-text-error')}
      rows={10}
      minHeight="min-h-60"
    />
  );
  const previewCaption = (
    <p className="type-body-small text-text-secondary">{t('previewHint')}</p>
  );
  let previewBody = null;
  if (values.postText.trim())
    previewBody = (
      <UserMarkdown source={values.postText} uploads={values.uploads} />
    );
  else if (wide)
    previewBody = (
      <p className="type-body text-text-secondary">{t('previewEmpty')}</p>
    );
  const preview = (
    <div className="space-y-space-3">
      {!wide && previewCaption}
      {previewBody}
      {wide && previewCaption}
    </div>
  );
  return (
    <div className="wide:grid-cols-[45rem_35rem] gap-space-6 grid min-w-0 items-start lg:grid-cols-[minmax(0,720px)_minmax(240px,300px)] lg:justify-between">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void publish();
        }}
        className="space-y-space-5 min-w-0"
        data-draft-ready={draft.ready}
        aria-label={t(edit ? 'editHeading' : 'heading')}
      >
        {errorFields.length > 0 && (
          <div
            ref={summary}
            tabIndex={-1}
            role="alert"
            className={cx(
              'border-status-danger rounded-large p-space-4 border',
              focusRing,
            )}
          >
            <h2 className="type-title-sm">
              {t('summary', { count: errorFields.length })}
            </h2>
            <ul className="ps-space-5 list-disc">
              {errorFields.map((field) => (
                <li key={field}>
                  <a
                    href={`#${fieldIds[field]}`}
                    className={cx('text-action-primary underline', focusRing)}
                    onClick={(event) => {
                      event.preventDefault();
                      if (field === 'postText') setTab('write');
                      requestAnimationFrame(() => {
                        const input = document.getElementById(fieldIds[field]);
                        if (input)
                          liquidScrollTo(input, {
                            block: 'center',
                            focus: true,
                          });
                      });
                    }}
                  >
                    {String(errors[field]?.message)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {edit && (
          <p className="type-body text-text-secondary">
            {t(statusMessage, {
              published: date(edit.publishedAt || edit.createdAt),
              edited: date(edit.editedAt || edit.createdAt),
              sharing: t(`${edit.visibility}Status`),
            })}
          </p>
        )}
        <fieldset disabled={locked} className="space-y-space-5 min-w-0">
          <legend className="sr-only">{t('heading')}</legend>
          <Field disabled={locked}>
            <FieldLabel className="type-label">{t('title')}</FieldLabel>
            <Input
              id={fieldIds.postTitle}
              required
              maxLength={NOTE_LIMITS.titleMax}
              {...register('postTitle', {
                onBlur: () => leaveField('postTitle'),
              })}
              value={values.postTitle}
              onValueChange={(value) => change('postTitle', value)}
              aria-invalid={!!errors.postTitle}
              aria-describedby={`title-hint ${errors.postTitle ? 'note-title-error' : ''}`}
              placeholder={t('titlePlaceholder')}
              className={cx(inputBase, 'rounded-medium px-space-3')}
              data-testid="post-title-input"
            />
            <div
              id="title-hint"
              className="type-caption text-text-secondary gap-space-2 flex justify-between"
            >
              <span>{t('titleHint')}</span>
              <span>{t('titleCount', { count: values.postTitle.length })}</span>
            </div>
            {errorLine('postTitle')}
          </Field>
          <section className="space-y-space-2" aria-labelledby="note-label">
            <h2 id="note-label" className="type-label">
              {t('note')}
            </h2>
            {wide ? (
              textInput
            ) : (
              <Tabs
                label={t('note')}
                value={tab}
                onValueChange={setTab}
                tabs={[
                  {
                    value: 'write',
                    label: t('write'),
                    disabled: locked,
                    content: textInput,
                    // Pictures still uploading go in at the cursor.
                    keepMounted: true,
                  },
                  {
                    value: 'preview',
                    label: t('preview'),
                    disabled: locked,
                    content: preview,
                  },
                ]}
              />
            )}
            {errorLine('postText')}
            <p id="note-hint" className="type-body-small text-text-secondary">
              {t('noteHint')}
            </p>
          </section>
          <section
            className="space-y-space-3"
            aria-labelledby="attachments-label"
          >
            <h2 id="attachments-label" className="type-label">
              {t('attachments')}
            </h2>
            <FileInput
              multiple
              value={[]}
              accept={[...UPLOAD_MIMES]}
              maxSize={UPLOAD_MAX_BYTES}
              disabled={locked}
              aria-label={t('attachments')}
              onValueChange={(files) => {
                attach(files);
              }}
              onReject={(rejected) => {
                for (const { file } of rejected) void upload(file);
              }}
            >
              <FileInputTrigger
                id={fieldIds.uploads}
                aria-describedby={`file-hint ${errors.uploads ? 'note-files-error' : ''}`}
                className={cx(
                  'type-label border-border-control text-action-primary rounded-pill px-space-5 min-h-11 border',
                  focusRing,
                )}
              >
                {t('attach')}
              </FileInputTrigger>
            </FileInput>
            <p id="file-hint" className="type-body-small text-text-secondary">
              {t('fileHint', {
                types: noteUploadKinds,
                limit: UPLOAD_MAX_BYTES / 1_000_000,
              })}
            </p>
            <ul className="space-y-space-3">
              {values.uploads.map((file) => (
                <li
                  key={file.id}
                  className="border-border-subtle gap-space-3 p-space-3 rounded-small flex min-w-0 flex-wrap items-center justify-between border"
                >
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p translate="no">{file.name}</p>
                    <p className="type-caption text-text-secondary">
                      {t('fileDetails', {
                        type: file.mediaType,
                        size: (file.sizeBytes / 1_000_000).toFixed(2),
                      })}
                    </p>
                  </div>
                  <Button
                    variant="text"
                    type="button"
                    aria-label={t('remove', { name: file.name })}
                    onClick={() =>
                      change(
                        'uploads',
                        getValues('uploads').filter(
                          (other) => other.id !== file.id,
                        ),
                      )
                    }
                  >
                    {t('removeLabel')}
                  </Button>
                </li>
              ))}
              {jobs.map((job) => (
                <li
                  key={job.id}
                  className="border-border-subtle space-y-space-2 p-space-3 rounded-small border wrap-anywhere"
                >
                  {job.error ? (
                    <p role="alert" className="text-status-danger">
                      {job.error}
                    </p>
                  ) : (
                    <>
                      <p role="status">
                        {t('fileProgress', {
                          name: job.file.name,
                          percent: job.progress,
                        })}
                      </p>
                      <progress
                        value={job.progress}
                        max={100}
                        aria-label={job.file.name}
                      />
                    </>
                  )}
                  <div className="gap-space-2 flex flex-wrap">
                    {job.error && !fileProblem(job.file) && (
                      <Button
                        variant="text"
                        type="button"
                        aria-label={t('retryFile', { name: job.file.name })}
                        onClick={() => void upload(job.file, job.id)}
                      >
                        {t('retry')}
                      </Button>
                    )}
                    <Button
                      variant="text"
                      type="button"
                      aria-label={t(job.error ? 'remove' : 'cancelUpload', {
                        name: job.file.name,
                      })}
                      onClick={() => removeJob(job)}
                    >
                      {t(job.error ? 'removeLabel' : 'cancel')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {errorLine('uploads')}
            <Button
              ref={linkTrigger}
              type="button"
              variant="secondary"
              disabled={locked}
              onClick={() => setAddingLink(true)}
            >
              {t('addLink')}
            </Button>
            <ul className="space-y-space-2">
              {values.links.map((link, index) => (
                <li
                  key={`${link.url}:${index}`}
                  className="border-border-subtle gap-space-3 p-space-3 rounded-small flex min-w-0 flex-wrap justify-between border"
                >
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p translate="no">{link.text}</p>
                    <p
                      className="type-caption text-text-secondary"
                      translate="no"
                    >
                      {new URL(link.url).host}
                    </p>
                  </div>
                  <Button
                    variant="text"
                    type="button"
                    aria-label={t('remove', { name: link.text })}
                    onClick={() =>
                      change(
                        'links',
                        getValues('links').filter((_, at) => at !== index),
                      )
                    }
                  >
                    {t('removeLabel')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
          <Field disabled={locked}>
            <FieldLabel>{t('tags')}</FieldLabel>
            <Input
              id={fieldIds.postTag}
              value={tagText}
              onValueChange={setTagText}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addTag();
                }
                if (event.key === 'Backspace' && !tagText) {
                  change('postTag', getValues('postTag').slice(0, -1));
                  clearErrors('postTag');
                }
              }}
              aria-invalid={!!errors.postTag}
              aria-describedby={`tag-hint ${errors.postTag ? 'note-tags-error' : ''}`}
              className={cx(inputBase, 'rounded-medium px-space-3')}
            />
            <FieldDescription id="tag-hint">{t('tagHint')}</FieldDescription>
            {errorLine('postTag')}
            <ul className="gap-space-2 flex flex-wrap">
              {values.postTag.map((tag) => (
                <li key={tag}>
                  <Button
                    variant="secondary"
                    type="button"
                    aria-label={t('remove', { name: tag })}
                    onClick={() => {
                      change(
                        'postTag',
                        getValues('postTag').filter((other) => other !== tag),
                      );
                      clearErrors('postTag');
                    }}
                  >
                    <span className="max-w-44 truncate" title={tag}>
                      {tag}
                    </span>{' '}
                    ×
                  </Button>
                </li>
              ))}
            </ul>
          </Field>
          <div
            ref={sharingChoice}
            id={fieldIds.postVisibility}
            tabIndex={-1}
            className="space-y-space-3"
          >
            <RadioGroup
              name="postVisibility"
              label={t('sharing')}
              value={values.postVisibility}
              disabled={locked}
              onValueChange={(value) =>
                change('postVisibility', value as NoteSharing)
              }
              options={NOTE_SHARING.map((value) => ({
                value,
                label: `${t(value)} — ${t(`${value}Description`)}`,
              }))}
            />
            <p className="type-body-small text-text-secondary">
              {t(edit ? 'editNotify' : 'notify')}
            </p>
            {edit?.visibility === 'delegators' &&
              values.postVisibility === 'everyone' && (
                <p className="border-status-warning type-body-small p-space-3 rounded-small border">
                  {t('widenWarning', { count: responseCount(edit.comments) })}
                </p>
              )}
            {edit &&
              SHARING_REACH[values.postVisibility] <
                SHARING_REACH[edit.visibility] && (
                <p className="type-body-small text-text-secondary">
                  {t('narrowWarning')}
                </p>
              )}
          </div>
        </fieldset>
        {conflict && (
          <div
            role="alert"
            className="border-status-warning space-y-space-3 p-space-4 rounded-small border"
          >
            <p>{t('conflict')}</p>
            <Link href={noteHref}>{t('currentVersion')}</Link>
          </div>
        )}
        {failed && (
          <div
            role="alert"
            className="border-status-danger space-y-space-3 p-space-4 rounded-small border"
          >
            <p>{t(failureMessage)}</p>
            {!edit && failed === 'uncertain' && pending.current && (
              <>
                <p>{t('uncertain')}</p>
                <Link href={noteHref}>{t('checkNotes')}</Link>
              </>
            )}
          </div>
        )}
        <NoteDraftStatus
          edit={!!edit}
          restoredAt={draft.restoredAt}
          state={draft.state}
          onDiscard={async () => {
            if (!(await draft.discard())) return false;
            version.current = edit?.version;
            for (const controller of activeUploads.current.values())
              controller.abort();
            activeUploads.current.clear();
            forgetRequest();
            setFailed(null);
            setJobs([]);
            setTagText('');
            setLinkText('');
            setLinkUrl('');
            return true;
          }}
        />
        <div className="gap-space-3 flex flex-wrap items-center">
          <OnlineButton
            type="submit"
            pending={busy}
            disabled={conflict}
            pendingLabel={t(edit ? 'saving' : 'publishing')}
            pendingAnnouncement={t(edit ? 'savingLine' : 'publishingLine')}
            data-agent-confirm={t('publishConfirm')}
          >
            {actionLabel}
          </OnlineButton>
          {edit && (
            <DeleteNote
              id={edit.id}
              drepId={targetId}
              title={edit.title}
              responseCount={responseCount(edit.comments)}
              disabled={locked || confirmSharing || addingLink}
              clearDraft={() => draft.clear()}
            />
          )}
          <Button type="button" href={noteHref} variant="text">
            {t('cancel')}
          </Button>
        </div>
        <p role="status" className="type-body-small">
          {busy ? t(edit ? 'savingLine' : 'publishingLine') : null}
        </p>
      </form>
      <div className="lg:sticky-rail space-y-space-5 min-w-0">
        {wide && (
          <section
            aria-labelledby="note-wide-preview"
            aria-busy={busy}
            inert={locked}
            className="space-y-space-4 min-w-0 wrap-anywhere"
          >
            <h2 id="note-wide-preview" className="type-title-sm">
              {t('preview')}
            </h2>
            {preview}
          </section>
        )}
        <aside
          aria-labelledby="before-publish"
          className="border-border-subtle bg-surface-raised rounded-large space-y-space-4 p-space-5 border"
        >
          <h2 id="before-publish" className="type-title-sm">
            {t(edit ? 'beforeSave' : 'before')}
          </h2>
          <ul className="type-body-small text-text-secondary space-y-space-4">
            {(
              [
                'beforeChain',
                'beforeChange',
                'beforeResponses',
                'beforeRationale',
              ] as const
            ).map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
        </aside>
      </div>
      {edit && (
        <NoteWidenDialog
          open={confirmSharing}
          busy={busy}
          title={values.postTitle}
          count={responseCount(edit.comments)}
          onKeep={() => {
            if (gate.current) return;
            setConfirmSharing(false);
            change('postVisibility', 'delegators');
          }}
          onConfirm={() => void publish(true)}
          finalFocus={() => sharingChoice.current}
        />
      )}
      <Modal
        noteDialog
        title={t('addLink')}
        open={addingLink}
        onOpenChange={(open) => {
          setAddingLink(open);
          if (!open) {
            clearErrors('links');
          }
        }}
        finalFocus={() => linkTrigger.current}
      >
        <div className="space-y-space-3">
          <Field disabled={locked}>
            <FieldLabel>{t('linkText')}</FieldLabel>
            <Input
              id={fieldIds.links}
              value={linkText}
              onValueChange={setLinkText}
              className={cx(inputBase, 'rounded-medium px-space-3')}
            />
          </Field>
          <Field disabled={locked}>
            <FieldLabel>{t('linkUrl')}</FieldLabel>
            <Input
              value={linkUrl}
              onValueChange={setLinkUrl}
              type="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={!!errors.links}
              aria-describedby={errors.links ? 'note-links-error' : undefined}
              className={cx(inputBase, 'rounded-medium px-space-3')}
            />
          </Field>
          <div className="gap-space-2 flex flex-wrap">
            <Button type="button" variant="secondary" onClick={addLink}>
              {t('useLink')}
            </Button>
            <Button
              type="button"
              variant="text"
              onClick={() => {
                setAddingLink(false);
                setLinkText('');
                setLinkUrl('');
                clearErrors('links');
              }}
            >
              {t('cancel')}
            </Button>
          </div>
          {errorLine('links')}
        </div>
      </Modal>
    </div>
  );
}
