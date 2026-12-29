'use client';

import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Button } from '@/components/ui/Button';
import { inputBase } from '@/components/ui/classes';

const MAX_BYTES = 65536;

export function SignerJSONInput({
  onSubmit,
  busy,
  submitLabel,
  uploadLabel,
  pasteLabel,
  invalidPaste,
  invalidFile,
}: {
  onSubmit: (json: string) => void;
  busy?: boolean;
  submitLabel?: string;
  uploadLabel?: string;
  pasteLabel?: string;
  invalidPaste?: string;
  invalidFile?: string;
}) {
  const t = useTranslations('signedMessage');
  const [json, setJSON] = useState('');
  const [error, setError] = useState<'paste' | 'file'>();
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  function submit(value: string) {
    if (new TextEncoder().encode(value).length > MAX_BYTES)
      throw new Error('invalid_json');
    onSubmit(value);
  }
  async function read(file: File | undefined) {
    if (!file || busy || reading) return;
    setReading(true);
    setError(undefined);
    try {
      if (file.size > MAX_BYTES) throw new Error('invalid_json');
      const value = await file.text();
      if (input.current) submit(value);
    } catch {
      setError('file');
    } finally {
      setReading(false);
    }
  }
  return (
    <div className="gap-space-2 grid min-w-0">
      <Field>
        <FieldLabel>{pasteLabel ?? t('offlinePaste')}</FieldLabel>
        <Textarea
          className={`${inputBase} rounded-medium p-space-3 type-mono h-auto min-h-24`}
          dir="ltr"
          rows={4}
          value={json}
          maxLength={MAX_BYTES}
          autoComplete="off"
          spellCheck={false}
          disabled={busy || reading}
          aria-invalid={error === 'paste' || undefined}
          aria-describedby={error === 'paste' ? errorId : undefined}
          onValueChange={(value) => {
            setJSON(value);
            setError(undefined);
          }}
        />
      </Field>
      <div className="gap-space-2 flex flex-wrap">
        <Button
          disabled={busy || reading || !json.trim()}
          onClick={() => {
            setError(undefined);
            try {
              submit(json);
            } catch {
              setError('paste');
            }
          }}
        >
          {submitLabel ?? t('offlineSubmit')}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void read(file);
          }}
        />
        <Button
          variant="secondary"
          disabled={busy || reading}
          aria-describedby={error === 'file' ? errorId : undefined}
          onClick={() => input.current?.click()}
        >
          {uploadLabel ?? t('offlineUpload')}
        </Button>
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="type-body-small text-status-danger"
        >
          {error === 'file'
            ? (invalidFile ?? t('offlineInvalidFile'))
            : (invalidPaste ?? t('offlineInvalidJSON'))}
        </p>
      )}
    </div>
  );
}
