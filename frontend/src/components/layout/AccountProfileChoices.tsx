'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import {
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
} from '@ui-sdk/react/menu';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { useAccountMenu } from '@/context/accountMenuContext';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { renderJsonLdValue } from '@/lib';
import { Icon } from '@/components/ui/Icon';

const rowClass =
  'type-body data-highlighted:bg-state-hover data-checked:bg-surface-sunken data-checked:font-semibold ui-focus:outline-focus-ring flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-space-3 rounded-small px-space-4 py-space-2 text-start ui-focus:outline-2 ui-focus:-outline-offset-2';

function ProfileName({ id }: { id: string }) {
  const { metadata } = useGetDRepMetadataQuery(id);
  const value = metadata?.body?.givenName || metadata?.body?.dRepName;
  const name = value ? renderJsonLdValue(value) : id;
  const label = typeof name === 'string' && name.trim() ? name : id;
  return (
    <span className="min-w-0 truncate" title={label}>
      {label}
    </span>
  );
}

export function AccountProfileChoices({
  mobile = false,
}: {
  mobile?: boolean;
}) {
  const { profiles, profileId, selectProfile } = useAccountMenu();
  const t = useTranslations('walletMenu');
  const labelId = useId();
  if (profiles.length < 2) return null;
  if (mobile)
    return (
      <div className="border-border-subtle pb-space-2 border-b">
        <p
          id={labelId}
          className="type-caption-strong text-text-secondary px-space-4 py-space-2"
        >
          {t('profiles')}
        </p>
        <RadioGroup
          aria-labelledby={labelId}
          value={profileId}
          onValueChange={(id) => {
            if (id) selectProfile(id);
          }}
        >
          {profiles.map((profile) => (
            <Radio
              key={profile.claimedDRepBech32}
              value={profile.claimedDRepBech32}
              render={<button type="button" />}
              className={rowClass}
            >
              <ProfileName id={profile.claimedDRepBech32} />
              <RadioIndicator className="text-action-primary shrink-0">
                <Icon name="check" size={16} />
              </RadioIndicator>
            </Radio>
          ))}
        </RadioGroup>
      </div>
    );
  return (
    <MenuRadioGroup
      name="profiles"
      aria-labelledby={labelId}
      value={profileId}
      onValueChange={selectProfile}
    >
      <MenuGroupLabel
        id={labelId}
        className="type-caption-strong text-text-secondary px-space-4 py-space-2"
      >
        {t('profiles')}
      </MenuGroupLabel>
      {profiles.map((profile) => (
        <MenuRadioItem
          key={profile.claimedDRepBech32}
          value={profile.claimedDRepBech32}
          className={rowClass}
        >
          <ProfileName id={profile.claimedDRepBech32} />
          <MenuItemIndicator className="text-action-primary shrink-0">
            <Icon name="check" size={16} />
          </MenuItemIndicator>
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}
