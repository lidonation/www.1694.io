'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { SelectButton } from '@/components/ui/SelectButton';
import type {
  EntityBodyOfWork,
  LinkedAward,
  WorkAward,
} from '@/lib/entityBodyOfWork';
import { isRepositoryAddress } from '@/lib/githubRepository';
import {
  submitWorkRequest,
  workInputSchema,
  type WorkRequest,
} from '@/services/requests/actionTies';
import { ReviewError } from '@/services/requests/reviewer';
import { useSourceName } from './bodyOfWork/useSourceName';

type Draft = {
  topic: 'suggest' | 'report';
  workKind: 'repository' | 'app';
  address: string;
  name: string;
  award: string;
  link: string;
  evidenceUrl: string;
};
type InvalidField = 'address' | 'name' | 'link' | 'evidenceUrl';
type ReportedWork = Extract<WorkRequest, { kind: 'report_link' }>['work'];
type WorkLink = { work: ReportedWork; name: string; award: WorkAward };
type Failure = 'failed' | 'conflict' | 'repositoryNotFound' | 'appNotFound';

const none = 'none';
const keyOf = ({ source, id }: WorkAward) => `${source} ${id}`;
const nameOf = ({ title, id }: WorkAward) => title?.trim() || id;

function awardsOf(work: EntityBodyOfWork) {
  const linked = [...work.repositories, ...work.apps]
    .flatMap(({ awards }) => awards)
    .flatMap(({ award }) => (award ? [award] : []));
  return new Map(
    [...linked, ...work.awardsWithoutWork].map((award) => [
      keyOf(award),
      award,
    ]),
  );
}

/** One link to a whole organisation shows on each of its repositories, and is one link here. */
function linksOf(work: EntityBodyOfWork) {
  const links = new Map<string, WorkLink>();
  const add = (
    awards: readonly LinkedAward[],
    of: (organisation: string | null) => Omit<WorkLink, 'award'>,
  ) => {
    for (const { award, organisation } of awards) {
      if (!award) continue;
      const link = of(organisation);
      links.set(`${link.work.kind} ${link.work.ref} ${keyOf(award)}`, {
        ...link,
        award,
      });
    }
  };
  for (const { name, awards } of work.repositories)
    add(awards, (organisation) =>
      organisation
        ? {
            work: { kind: 'github_organisation', ref: organisation },
            name: organisation,
          }
        : {
            work: { kind: 'github_repository', ref: name.toLowerCase() },
            name,
          },
    );
  for (const { label, name, awards } of work.apps)
    add(awards, () => ({
      work: { kind: 'leaderboard_app', ref: label },
      name: name ?? label,
    }));
  return links;
}

function failureOf(error: unknown, draft: Draft): Failure {
  const status = error instanceof ReviewError ? error.status : null;
  if (status === 409) return 'conflict';
  if (status === 422 && draft.topic === 'suggest')
    return draft.workKind === 'app' ? 'appNotFound' : 'repositoryNotFound';
  return 'failed';
}

export function EntityWorkRequest({
  slug,
  name,
  work,
  onClose,
  finalFocus,
}: {
  slug: string;
  name: string;
  work: EntityBodyOfWork;
  onClose: () => void;
  finalFocus?: () => HTMLElement | null;
}) {
  const t = useTranslations('entityWorkRequest');
  const sourceName = useSourceName();
  const awards = useMemo(() => awardsOf(work), [work]);
  const links = useMemo(() => linksOf(work), [work]);
  const [draft, setDraft] = useState<Draft>({
    topic: 'suggest',
    workKind: 'repository',
    address: '',
    name: '',
    award: none,
    link: none,
    evidenceUrl: '',
  });
  const [errors, setErrors] = useState<InvalidField[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (failure || errors.length || sent) notice.current?.focus();
  }, [failure, errors, sent]);

  function update<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((old) => ({ ...old, [field]: value }));
    setFailure(null);
    setErrors((old) =>
      field === 'topic' || field === 'workKind'
        ? []
        : old.filter((key) => key !== field),
    );
  }

  function read(): WorkRequest | InvalidField[] {
    const invalid: InvalidField[] = [];
    const proof = workInputSchema.safeParse({
      evidenceUrl: draft.evidenceUrl.trim(),
    });
    const evidenceUrl = proof.data?.evidenceUrl ?? '';
    const link = links.get(draft.link);
    if (draft.topic === 'report') {
      if (!link) invalid.push('link');
      if (!proof.success) invalid.push('evidenceUrl');
      if (!link || invalid.length) return invalid;
      const { source, id } = link.award;
      return {
        kind: 'report_link',
        work: link.work,
        award: { source, id },
        evidenceUrl,
      };
    }
    const app = draft.workKind === 'app';
    if (app && !draft.name.trim()) invalid.push('name');
    if (!app && !isRepositoryAddress(draft.address)) invalid.push('address');
    if (!proof.success) invalid.push('evidenceUrl');
    if (invalid.length) return invalid;
    const award = awards.get(draft.award);
    return {
      kind: 'suggest_work',
      work: app
        ? { kind: 'leaderboard_app', name: draft.name.trim() }
        : { kind: 'github_repository', address: draft.address.trim() },
      ...(award && { award: { source: award.source, id: award.id } }),
      evidenceUrl,
    };
  }

  async function send() {
    if (busy.current) return;
    const input = read();
    if (Array.isArray(input)) {
      setFailure(null);
      setErrors(input);
      return;
    }
    busy.current = true;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    setErrors([]);
    try {
      await submitWorkRequest(slug, input, controller.signal);
      if (!controller.signal.aborted) setSent(true);
    } catch (error) {
      if (!controller.signal.aborted) setFailure(failureOf(error, draft));
    } finally {
      busy.current = false;
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const error = (field: InvalidField) =>
    errors.includes(field) ? t(`${field}Error`) : undefined;
  const address = {
    maxLength: 2000,
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    disabled: pending,
  } as const;
  let feedback = { title: t('checkTitle'), body: t('checkBody') };
  if (sent)
    feedback = { title: t('sent'), body: t('sentBody', { entity: name }) };
  else if (failure)
    feedback = { title: t(`${failure}Title`), body: t(`${failure}Body`) };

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
            <OnlineButton
              type="submit"
              form="entity-work-request"
              pending={pending}
              pendingLabel={t('sending')}
            >
              {t('send')}
            </OnlineButton>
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
            <Alert kind={sent ? 'success' : 'danger'} title={feedback.title}>
              {feedback.body}
            </Alert>
          </div>
        )}
        {!sent && (
          <>
            <p>{t('intro', { entity: name })}</p>
            <form
              id="entity-work-request"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
              className="gap-space-4 flex min-w-0 flex-col"
            >
              {links.size > 0 && (
                <RadioGroup
                  label={t('topic')}
                  name="topic"
                  value={draft.topic}
                  onValueChange={(value) =>
                    update('topic', value === 'report' ? 'report' : 'suggest')
                  }
                  disabled={pending}
                  options={[
                    { value: 'suggest', label: t('suggest') },
                    { value: 'report', label: t('report') },
                  ]}
                />
              )}
              {draft.topic === 'suggest' && (
                <>
                  <RadioGroup
                    label={t('workKind')}
                    name="workKind"
                    horizontal
                    value={draft.workKind}
                    onValueChange={(value) =>
                      update('workKind', value === 'app' ? 'app' : 'repository')
                    }
                    disabled={pending}
                    options={[
                      { value: 'repository', label: t('repository') },
                      { value: 'app', label: t('app') },
                    ]}
                  />
                  {draft.workKind === 'repository' ? (
                    <Field
                      {...address}
                      key="address"
                      label={t('address')}
                      name="address"
                      type="url"
                      value={draft.address}
                      onValueChange={(value) => update('address', value)}
                      required
                      error={error('address')}
                      description={t('addressHint')}
                    />
                  ) : (
                    <Field
                      {...address}
                      key="name"
                      maxLength={200}
                      label={t('name')}
                      name="name"
                      value={draft.name}
                      onValueChange={(value) => update('name', value)}
                      required
                      error={error('name')}
                      description={t('nameHint')}
                    />
                  )}
                  {awards.size > 0 && (
                    <SelectButton
                      label={t('award')}
                      showLabel
                      name="award"
                      value={draft.award}
                      onValueChange={(value) => update('award', value)}
                      disabled={pending}
                      options={[
                        { value: none, label: t('noAward') },
                        ...[...awards].map(([value, award]) => ({
                          value,
                          label: nameOf(award),
                          group: sourceName(award.source),
                        })),
                      ]}
                    />
                  )}
                </>
              )}
              {draft.topic === 'report' && (
                <div className="gap-space-2 flex min-w-0 flex-col">
                  <SelectButton
                    label={t('link')}
                    showLabel
                    name="link"
                    value={draft.link}
                    onValueChange={(value) => update('link', value)}
                    disabled={pending}
                    options={[
                      { value: none, label: t('chooseLink') },
                      ...[...links].map(([value, link]) => ({
                        value,
                        label: t('linkOption', {
                          work:
                            link.work.kind === 'github_organisation'
                              ? t('organisation', { name: link.name })
                              : link.name,
                          award: nameOf(link.award),
                        }),
                      })),
                    ]}
                  />
                  {error('link') && (
                    <p className="type-body-small text-status-danger">
                      {error('link')}
                    </p>
                  )}
                </div>
              )}
              <Field
                {...address}
                label={t('evidenceUrl')}
                name="evidenceUrl"
                type="url"
                value={draft.evidenceUrl}
                onValueChange={(value) => update('evidenceUrl', value)}
                required
                error={error('evidenceUrl')}
                description="https://"
              />
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
