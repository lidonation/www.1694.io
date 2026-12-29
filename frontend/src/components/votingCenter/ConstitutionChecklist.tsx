'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Toggle, ToggleGroup } from '@ui-sdk/react/toggle';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import {
  cx,
  inputBase,
  outlinedControl,
  raisedPanel,
} from '@/components/ui/classes';
import { ConstitutionCitation } from './ConstitutionCitation';
import {
  checklistHref,
  checklistItems,
  checklistSource,
  citationRange,
  checklistVersion,
  markedChecklistItems,
} from '@/lib/votingCenter/constitutionChecklist';
import {
  CHECKLIST_COMMENT_LIMIT,
  checklistMarks,
  type ChecklistActionType,
  type ChecklistCitation,
  type ChecklistDraft,
  type ChecklistItem,
} from '@/lib/votingCenter/constitutionChecklist.types';
import { RATIONALE_CHARACTER_LIMIT } from '@/lib/votingCenterRationale.types';
import { getChecklistConstitutionHistory } from '@/services/requests/getChecklistConstitutionHistory';

type Translate = ReturnType<typeof useTranslations<'votingCenter.checklist'>>;
const emptyAnswer = { mark: null, comment: '' };

function citationLabel(t: Translate, citation: ChecklistCitation) {
  if ('article' in citation) {
    const { article, section, clause, endClause } = citation;
    if (clause !== undefined && endClause !== undefined)
      return t('articlePair', {
        article,
        start: `${section}.${clause}`,
        end: `${section}.${endClause}`,
      });
    return t('article', {
      article,
      section: clause === undefined ? String(section) : `${section}.${clause}`,
    });
  }
  const { appendix, section, guardrail, through, distinct } = citation;
  if (guardrail && through)
    return t(distinct ? 'guardrailPair' : 'guardrailRange', {
      appendix,
      start: guardrail,
      end: through,
    });
  if (guardrail) return t('guardrail', { appendix, guardrail });
  return through
    ? t('appendixRange', { appendix, start: section, end: through })
    : t('appendix', { appendix, section });
}

// Keep a comment on its own list line and treat it as prose, not Markdown.
const commentText = (text: string) =>
  text
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/[\\`*_{}\[\]<>~|]/gu, '\\$&');

export function checklistRationale(t: Translate, draft?: ChecklistDraft) {
  const data = checklistVersion(draft?.version);
  if (!draft?.include || !data) return '';
  const marked = markedChecklistItems(draft);
  if (!marked.length) return '';
  return [
    t('header', {
      version: data.version,
      constitution: `v${data.mainnetVersionId}`,
      epoch: data.inForceFromEpoch,
    }),
    ...marked.map(({ item, mark, comment }) => {
      const line = t('line', {
        mark: t(`mark.${mark}`),
        question: t(`questions.${item.message}`),
        citations: item.citations
          .map((citation) => citationLabel(t, citation))
          .join(' · '),
      });
      return `- ${comment.trim() ? t('withComment', { line, comment: commentText(comment) }) : line}`;
    }),
  ].join('\n');
}

export function ConstitutionChecklist({
  type,
  draft,
  onChange,
  pending,
  closed = false,
}: {
  type: ChecklistActionType | null;
  draft?: ChecklistDraft;
  onChange?: (draft: ChecklistDraft) => void;
  pending?: boolean;
  closed?: boolean;
}) {
  const t = useTranslations('votingCenter.checklist');
  const locale = useLocale();
  const types = useTranslations('governanceReference.type');
  const titleId = useId();
  const data = checklistVersion(draft?.version);
  const actionType = draft?.actionType ?? type;
  const history = useQuery({
    queryKey: ['voting-center-constitution-history'],
    queryFn: ({ signal }) => getChecklistConstitutionHistory(signal),
    enabled: Boolean(data && actionType),
    retry: false,
  });
  const currentHash =
    history.data?.ledgerConstitution?.anchor.hash.toLowerCase();
  const value =
    draft ??
    (data && actionType
      ? { version: data.version, actionType, include: false, answers: {} }
      : undefined);
  if (!data || !value || !actionType)
    return (
      <section aria-labelledby={titleId} className={raisedPanel}>
        <h2 id={titleId} className="type-title-md">
          {t('title')}
        </h2>
        <p>{t('unsupported')}</p>
      </section>
    );
  const citationLink = (citation?: ChecklistCitation) =>
    checklistHref(data, locale, CONFIGURED_NETWORK, history.data, citation);
  const source = checklistSource(data, CONFIGURED_NETWORK, history.data);
  const items = checklistItems(data, actionType);
  const marked = markedChecklistItems(value);
  const counts = { yes: 0, no: 0, unsure: 0 };
  for (const { mark } of marked) counts[mark]++;
  const update = (
    item: ChecklistItem,
    patch: Partial<ChecklistDraft['answers'][string]>,
  ) => {
    if (!closed && !pending)
      onChange?.({
        ...value,
        answers: {
          ...value.answers,
          [item.id]: { ...(value.answers[item.id] ?? emptyAnswer), ...patch },
        },
      });
  };
  const groups = [
    { title: 'common', items: data.common },
    { title: 'specific', items: data.byType[actionType] },
  ] as const;
  return (
    <section
      aria-labelledby={titleId}
      className={cx(raisedPanel, 'gap-space-4 flex flex-col')}
    >
      <h2 id={titleId} className="type-title-md">
        {t('title')}
      </h2>
      <p>
        {t('intro', {
          type: types(actionTypeKeys[actionType]),
          epoch: data.inForceFromEpoch,
        })}
      </p>
      <dl className="type-caption gap-space-1 flex flex-col">
        <div>
          <dt className="sr-only">{t('title')}</dt>
          <dd>{t('version', { version: data.version })}</dd>
        </div>
        <div>
          <dt>{t('hash')}</dt>
          <dd className="type-mono wrap-anywhere">{data.anchorHash}</dd>
        </div>
      </dl>
      <div>
        <Link {...citationLink()}>{t('read')}</Link>
      </div>
      {history.isPending && <p role="status">{t('loading')}</p>}
      {history.isError && (
        <div className="gap-space-2 flex flex-wrap items-center">
          <p role="status">{t('failed')}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void history.refetch()}
            disabled={history.isFetching}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {currentHash && currentHash !== data.anchorHash && (
        <p role="status">{t(marked.length ? 'changed' : 'different')}</p>
      )}
      {closed && <p>{t('closed')}</p>}
      <p role="status" className="type-body-strong">
        {t('count', { marked: marked.length, total: items.length, ...counts })}
      </p>
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <div key={group.title} className="gap-space-2 flex flex-col">
            <h3 className="type-title-sm">{t(group.title)}</h3>
            <ul className="gap-space-3 flex flex-col">
              {group.items.map((item) => {
                const answer = value.answers[item.id] ?? emptyAnswer;
                const question = t(`questions.${item.message}`);
                const length = answer.comment.length;
                const invalid = length > CHECKLIST_COMMENT_LIMIT;
                return (
                  <li
                    key={item.id}
                    className="border-border-subtle rounded-medium gap-space-2 p-space-3 flex min-w-0 flex-col border"
                  >
                    <p className="type-body-strong">{question}</p>
                    <div className="gap-space-2 flex flex-wrap">
                      {item.citations.map((citation) => {
                        const label = citationLabel(t, citation);
                        const link = citationLink(citation);
                        // Only mainnet 1694.io serves a version this network lacks: link out to it.
                        return link.external ? (
                          <Link key={label} {...link}>
                            {label}
                          </Link>
                        ) : (
                          <ConstitutionCitation
                            key={label}
                            label={label}
                            versionId={source.versionId}
                            {...citationRange(citation)}
                            href={link.href}
                          />
                        );
                      })}
                    </div>
                    {closed ? (
                      <>
                        <p>
                          {answer.mark
                            ? t(`mark.${answer.mark}`)
                            : t('unmarked')}
                        </p>
                        {answer.comment && (
                          <p className="wrap-anywhere whitespace-pre-wrap">
                            {answer.comment}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <ToggleGroup
                          aria-label={question}
                          value={answer.mark ? [answer.mark] : []}
                          deselectable
                          disabled={pending}
                          onValueChange={(marks) =>
                            update(item, { mark: marks[0] ?? null })
                          }
                          className="gap-space-2 flex flex-wrap"
                        >
                          {checklistMarks.map((mark) => (
                            <Toggle
                              key={mark}
                              value={mark}
                              className={cx(
                                outlinedControl,
                                'type-label rounded-small data-pressed:border-action-primary data-pressed:bg-action-primary data-pressed:text-action-on-primary px-space-3 min-h-11',
                              )}
                            >
                              <span className="gap-space-1 inline-flex items-center">
                                {answer.mark === mark && (
                                  <Icon name="check" size={16} />
                                )}
                                {t(`mark.${mark}`)}
                              </span>
                            </Toggle>
                          ))}
                        </ToggleGroup>
                        <Field
                          invalid={invalid}
                          disabled={pending}
                          className="gap-space-1 flex flex-col"
                        >
                          <FieldLabel className="type-label">
                            {t('comment')}
                            <span className="sr-only"> — {question}</span>
                          </FieldLabel>
                          <Textarea
                            value={answer.comment}
                            onValueChange={(comment) =>
                              update(item, { comment })
                            }
                            rows={2}
                            className={cx(
                              inputBase,
                              'rounded-small p-space-2 h-auto resize-y',
                            )}
                          />
                          <FieldDescription className="type-caption">
                            {invalid
                              ? t('commentTooLong', {
                                  length,
                                  limit: CHECKLIST_COMMENT_LIMIT,
                                  excess: length - CHECKLIST_COMMENT_LIMIT,
                                })
                              : t('commentLength', {
                                  length,
                                  limit: CHECKLIST_COMMENT_LIMIT,
                                })}
                          </FieldDescription>
                        </Field>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      {!closed && (
        <div className="gap-space-2 flex flex-col items-start">
          <Checkbox
            label={t('include')}
            checked={value.include}
            disabled={pending}
            onCheckedChange={(include) => onChange?.({ ...value, include })}
          />
          <p className="type-caption text-text-secondary">
            {t('public', { limit: RATIONALE_CHARACTER_LIMIT })}
          </p>
          <p className="type-caption text-text-secondary">{t('saved')}</p>
          <OnlineButton type="submit" pending={pending}>
            {t('review')}
          </OnlineButton>
        </div>
      )}
    </section>
  );
}
