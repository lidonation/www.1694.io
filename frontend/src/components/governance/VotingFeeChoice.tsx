'use client';

import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import {
  DEFAULT_DONATION_ADA,
  donationLovelace,
} from '@/lib/cardano/votingCenterFees';
import type { FeeFallback, FeeSelection } from '@/lib/cardano/votingCenterFees';

export function VotingFeeChoice({
  value,
  onChange,
  fallback,
  disabled,
  walletRequirement,
  creatorPays = false,
}: {
  value: FeeSelection;
  onChange: (choice: FeeSelection) => void;
  fallback?: FeeFallback;
  disabled?: boolean;
  creatorPays?: boolean;
  walletRequirement?: { reason: string; connect: React.ReactNode };
}) {
  const t = useTranslations('votingFees');
  const title = useId();
  const errorId = useId();
  const walletReason = useId();
  const [interacted, setInteracted] = useState(false);
  const donation = value.donationAda;
  let invalid = false;
  if (interacted && donation !== undefined) {
    try {
      donationLovelace(donation);
    } catch {
      invalid = true;
    }
  }
  const control =
    'inline-grid size-5 place-items-center border border-current focus-visible:outline data-disabled:opacity-50';
  return (
    <fieldset disabled={disabled} className="space-y-space-3">
      <legend id={title} className="font-semibold">
        {t('title')}
      </legend>
      <p role="status">{fallback ? t(fallback) : ''}</p>
      {creatorPays ? (
        <p>{t('selfPay')}</p>
      ) : (
        <RadioGroup
          aria-labelledby={title}
          value={value.mode}
          disabled={disabled}
          onValueChange={(mode) => {
            if (
              mode === 'sponsored' ||
              (mode === 'self-pay' && !walletRequirement)
            )
              onChange({ ...value, mode });
          }}
        >
          <label className="gap-space-2 flex items-center">
            <Radio
              className={`${control} rounded-pill`}
              value="sponsored"
              disabled={!!fallback}
            >
              <RadioIndicator className="rounded-pill size-2 bg-current" />
            </Radio>
            {t('sponsored')}
          </label>
          <label className="gap-space-2 flex items-center">
            <Radio
              className={`${control} rounded-pill`}
              value="self-pay"
              disabled={Boolean(walletRequirement)}
              aria-describedby={walletRequirement ? walletReason : undefined}
            >
              <RadioIndicator className="rounded-pill size-2 bg-current" />
            </Radio>
            {t('selfPay')}
          </label>
        </RadioGroup>
      )}
      {walletRequirement && (
        <div className="space-y-space-2">
          <p id={walletReason}>{walletRequirement.reason}</p>
          {walletRequirement.connect}
        </div>
      )}
      <label className="gap-space-2 flex items-center">
        <Checkbox
          className={`${control} rounded-small`}
          disabled={disabled || Boolean(walletRequirement)}
          checked={donation !== undefined}
          onCheckedChange={(checked) => {
            setInteracted(false);
            onChange({
              ...value,
              donationAda: checked ? DEFAULT_DONATION_ADA : undefined,
            });
          }}
        >
          <CheckboxIndicator aria-hidden="true">✓</CheckboxIndicator>
        </Checkbox>
        {t('donate')}
      </label>
      {donation !== undefined && (
        <label className="gap-space-1 grid">
          {t('amount')}
          <input
            type="text"
            inputMode="decimal"
            required
            pattern="[0-9]{1,10}(\.[0-9]{1,6})?"
            value={donation}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            className="px-space-2 py-space-1 rounded-small w-36 border border-current user-invalid:outline aria-invalid:outline"
            onBlur={() => setInteracted(true)}
            onInvalid={() => setInteracted(true)}
            onChange={(event) =>
              onChange({ ...value, donationAda: event.target.value })
            }
          />
          {invalid && <span id={errorId}>{t('invalidDonation')}</span>}
        </label>
      )}
    </fieldset>
  );
}
