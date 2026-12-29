'use client';
import { liquidScrollTo } from '@/lib/liquidScroll';
import { useProfileValidationMessage } from '@/hooks/useProfileValidationMessage';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Button } from '@/components/ui/Button';
import { inputBase } from '@/components/ui/classes';
import { parseProfileMetadata } from '@/lib/profileMetadataMerge';
import type {
  ProfileMetadataDocument,
  ProfileMetadataIssue,
} from '@/lib/profileMetadata.types';
import type { ProfileLimits } from '@/lib/profileLimits';

export function ProfileJsonLdEditor({
  document,
  limits,
  network,
  onApply,
  onCancel,
  onDirty,
  onTextChange,
}: {
  document: ProfileMetadataDocument;
  limits: ProfileLimits;
  network: number;
  onApply: (document: ProfileMetadataDocument) => Promise<void> | void;
  onCancel: () => void;
  onDirty: () => void;
  onTextChange?: (text: string) => void;
}) {
  const t = useTranslations('profileMetadata');
  const e = useTranslations('profileEdit');
  const [text, setText] = useState(() => JSON.stringify(document, null, 2));
  const validationMessage = useProfileValidationMessage();
  const [issues, setIssues] = useState<ProfileMetadataIssue[]>([]);
  const [saving, setSaving] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (issues.length && !saving) summary.current?.focus();
  }, [issues, saving]);
  const apply = async () => {
    const parsed = parseProfileMetadata(text, limits, network);
    setIssues(parsed.issues);
    if (!parsed.document) {
      return;
    }
    setSaving(true);
    try {
      await onApply(parsed.document);
    } catch {
      setIssues([{ field: '$', message: e('saveFailed') }]);
    } finally {
      setSaving(false);
    }
  };
  return (
    <section
      aria-label={t('editorTitle')}
      className="gap-space-4 flex min-w-0 flex-col"
    >
      <h2 className="type-title-sm">{t('editorTitle')}</h2>
      <p className="type-body-small text-text-secondary">
        {t('compatibility')}
      </p>
      <p className="type-body-small text-text-secondary">{t('unsigned')}</p>
      {issues.length > 0 && (
        <div
          ref={summary}
          tabIndex={-1}
          role="alert"
          className="border-status-danger rounded-medium focus:outline-focus-ring p-space-4 border focus:outline-2 focus:outline-offset-2"
        >
          <h3 className="type-label">{t('checkJson')}</h3>
          <ul className="mt-space-2 ps-space-5 list-disc">
            {issues.map((issue, index) => (
              <li key={index}>
                <a
                  href="#profile-jsonld"
                  className="underline"
                  onClick={(event) => {
                    event.preventDefault();
                    if (input.current)
                      liquidScrollTo(input.current, {
                        block: 'center',
                        focus: true,
                      });
                  }}
                >
                  {issue.field}: {validationMessage(issue.message, issue.line)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Field
        invalid={issues.length > 0}
        className="gap-space-2 flex min-w-0 flex-col"
      >
        <FieldLabel className="type-label">{t('document')}</FieldLabel>
        <Textarea
          ref={input}
          id="profile-jsonld"
          name="profileJsonLd"
          value={text}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          rows={18}
          aria-invalid={issues.length > 0}
          aria-describedby="profile-jsonld-help"
          onChange={(event) => {
            setText(event.target.value);
            onTextChange?.(event.target.value);
            setIssues([]);
            onDirty();
          }}
          className={`${inputBase} rounded-medium p-space-3 min-h-72 w-full resize-y font-mono`}
        />
        <FieldDescription
          id="profile-jsonld-help"
          className="type-caption text-text-secondary"
        >
          {t('limit', { max: limits.metadataBytes })}
        </FieldDescription>
      </Field>
      <div className="gap-space-3 flex flex-wrap">
        <Button pending={saving} onClick={() => void apply()}>
          {t('apply')}
        </Button>
        <Button variant="secondary" disabled={saving} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </section>
  );
}
