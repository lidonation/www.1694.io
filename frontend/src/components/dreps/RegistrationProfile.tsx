'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Field as UiField, FieldLabel, FieldError } from '@ui-sdk/react/field';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { useProfileValidationMessage } from '@/hooks/useProfileValidationMessage';
import { getProfileLimits } from '@/lib/profileLimits';
import {
  createProfileEditSchema,
  profileEditContent,
  profileEditDefaults,
} from '@/lib/profileEdit';
import { profileMetadataDocument } from '@/lib/profileMetadataMerge';
import { profileValuesFromMetadata } from '@/lib/metadataProcessor';

const textFields = ['objectives', 'motivations', 'qualifications'] as const;

export function RegistrationProfile({
  initial,
  onContinue,
}: {
  initial?: string;
  onContinue: (text?: string) => void;
}) {
  const t = useTranslations('drepRegistration');
  const m = useTranslations('profileEdit');
  const validationMessage = useProfileValidationMessage();
  const errorSummary = useRef<HTMLParagraphElement>(null);
  const limits = useQuery({
    queryKey: ['profile-limits'],
    queryFn: getProfileLimits,
  });
  const [values, setValues] = useState(() =>
    profileEditDefaults(
      initial ? profileValuesFromMetadata(JSON.parse(initial)) : {},
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const invalid = Object.keys(errors).length > 0;
  const [links, setLinks] = useState(() =>
    values.references.map((link, index) => ({ ...link, id: index })),
  );
  const [nextId, setNextId] = useState(links.length);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!limits.data) return;
    const result = createProfileEditSchema(
      limits.data,
      CONFIGURED_NETWORK_ID,
    ).safeParse({
      ...values,
      references: links.map(({ label, uri }) => ({ label, uri })),
    });
    if (!result.success) {
      setErrors(
        Object.fromEntries(
          result.error.issues.map((issue) => [
            issue.path.join('.'),
            validationMessage(issue.message),
          ]),
        ),
      );
      requestAnimationFrame(() => errorSummary.current?.focus());
      return;
    }
    onContinue(
      JSON.stringify(
        profileMetadataDocument(
          profileEditContent(
            {},
            {
              ...result.data,
              profileName: result.data.profileName ?? values.profileName.trim(),
            },
          ).values,
        ),
      ),
    );
  };
  return (
    <form
      onSubmit={submit}
      onChange={() => setErrors({})}
      noValidate
      className="gap-space-4 flex flex-col"
    >
      <p>{t('profileNotice')}</p>
      {invalid && (
        <p
          role="alert"
          tabIndex={-1}
          ref={errorSummary}
          className="text-status-danger"
        >
          {t('state.profileInvalid')}
        </p>
      )}
      {limits.isError && <p role="status">{t('state.profileLimitsError')}</p>}
      <Field
        label={m('name')}
        name="profileName"
        required
        error={errors.profileName}
        value={values.profileName}
        maxLength={limits.data?.nameCharacters}
        onChange={(event) =>
          setValues({ ...values, profileName: event.target.value })
        }
      />
      {textFields.map((field) => (
        <UiField
          key={field}
          invalid={errors[field] ? true : undefined}
          className="gap-space-2 flex flex-col"
        >
          <FieldLabel className="type-label text-text-primary">
            {m(field)}
          </FieldLabel>
          <MarkdownEditor
            label={m(field)}
            reader="anchor"
            compact
            minHeight="min-h-24"
            name={field}
            value={values[field]}
            onValueChange={(value) => {
              setErrors({});
              setValues({ ...values, [field]: value });
            }}
            aria-invalid={!!errors[field] || undefined}
            fieldDescription={errors[field] ? `${field}-problem` : undefined}
          />
          {errors[field] && (
            <FieldError match className="type-body-small text-status-danger">
              <span id={`${field}-problem`}>{errors[field]}</span>
            </FieldError>
          )}
        </UiField>
      ))}
      {links.map((link, index) => (
        <fieldset key={link.id} className="gap-space-2 flex flex-col">
          <legend className="type-label">
            {m('linkNumber', { number: index + 1 })}
          </legend>
          <Field
            label={m('linkLabel', { number: index + 1 })}
            name={`references.${index}.label`}
            error={errors[`references.${index}.label`]}
            value={link.label}
            onChange={(event) =>
              setLinks(
                links.map((item) =>
                  item.id === link.id
                    ? { ...item, label: event.target.value }
                    : item,
                ),
              )
            }
          />
          <Field
            label={m('linkUrl', { number: index + 1 })}
            name={`references.${index}.uri`}
            error={errors[`references.${index}.uri`]}
            type="url"
            value={link.uri}
            onChange={(event) =>
              setLinks(
                links.map((item) =>
                  item.id === link.id
                    ? { ...item, uri: event.target.value }
                    : item,
                ),
              )
            }
          />
          <div>
            <Button
              variant="text"
              onClick={() => {
                setErrors({});
                setLinks(links.filter((item) => item.id !== link.id));
              }}
            >
              {m('removeLink', { number: index + 1 })}
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button
          variant="text"
          disabled={!limits.data || links.length >= limits.data.linksPerKind}
          onClick={() => {
            setLinks([
              ...links,
              { id: nextId, label: '', uri: '', original: undefined },
            ]);
            setNextId(nextId + 1);
          }}
        >
          {m('addLink')}
        </Button>
      </div>
      <div className="gap-space-3 flex flex-wrap">
        <Button type="submit" disabled={!limits.data}>
          {t('publishReview')}
        </Button>
        <Button variant="secondary" onClick={() => onContinue()}>
          {t('skip')}
        </Button>
        {limits.isError && (
          <Button variant="text" onClick={() => void limits.refetch()}>
            {t('retry')}
          </Button>
        )}
      </div>
    </form>
  );
}
