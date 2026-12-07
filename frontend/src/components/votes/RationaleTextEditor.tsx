'use client';

import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { inputBase } from '@/components/ui/classes';

export function RationaleTextEditor({
  text,
  onChange,
  invalid,
  descriptionId,
}: {
  text: string;
  onChange: (text: string) => void;
  invalid?: boolean;
  descriptionId?: string;
}) {
  const t = useTranslations('ownerRationale');
  return (
    <Field className="flex min-w-0 flex-col gap-2">
      <FieldLabel className="type-label">{t('rationale')}</FieldLabel>
      <Textarea
        name="rationale"
        rows={6}
        value={text}
        onValueChange={onChange}
        aria-invalid={invalid || undefined}
        aria-describedby={descriptionId}
        className={`${inputBase} rounded-medium h-auto min-h-32 p-3`}
      />
      <FieldDescription>{t('guidance')}</FieldDescription>
    </Field>
  );
}
