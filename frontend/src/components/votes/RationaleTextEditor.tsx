'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';

export function RationaleTextEditor({
  text,
  onChange,
  invalid,
  descriptionId,
  disabled,
}: {
  text: string;
  onChange: (text: string) => void;
  invalid?: boolean;
  descriptionId?: string;
  disabled?: boolean;
}) {
  const t = useTranslations('ownerRationale');
  const guidanceId = useId();
  return (
    <Field className="gap-space-2 flex min-w-0 flex-col">
      <FieldLabel className="type-label">{t('rationale')}</FieldLabel>
      <MarkdownEditor
        label={t('rationale')}
        reader="anchor"
        disabled={disabled}
        name="rationale"
        rows={6}
        value={text}
        onValueChange={onChange}
        aria-invalid={invalid || undefined}
        fieldDescription={guidanceId}
        aria-describedby={descriptionId}
      />
      <FieldDescription>
        <span id={guidanceId}>{t('guidance')}</span>
      </FieldDescription>
    </Field>
  );
}
