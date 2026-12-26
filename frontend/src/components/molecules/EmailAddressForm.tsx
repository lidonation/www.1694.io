'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Button } from '@/components/ui/Button';

/** Asks where to send the confirmation link; nothing is connected until it is opened. */
export function EmailAddressForm({
  initial,
  busy,
  error,
  onSubmit,
}: {
  initial: string;
  busy: boolean;
  error: string;
  onSubmit: (address: string) => void;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  const [address, setAddress] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (address.trim()) onSubmit(address.trim());
      }}
    >
      <Field name="email" disabled={busy}>
        <FieldLabel className="type-label">{t('emailAddressLabel')}</FieldLabel>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Input
            type="email"
            value={address}
            onValueChange={setAddress}
            required
            maxLength={254}
            autoComplete="email"
            className="border-border-control bg-surface-raised text-text-primary rounded-medium type-body-small min-h-10 min-w-48 flex-1 border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={busy || !address.trim()}
            aria-busy={busy || undefined}
          >
            {t('emailSendLink')}
          </Button>
        </div>
        <FieldDescription className="type-caption text-text-secondary mt-2">
          {t('emailAddressHint')}
        </FieldDescription>
      </Field>
      {error && (
        <p role="alert" className="type-caption text-status-danger mt-2">
          {error}
        </p>
      )}
    </form>
  );
}
