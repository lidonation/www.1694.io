'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { cx } from '@/components/ui/classes';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { drepInitials, drepPictureSrc } from '@/lib/drepListIdentity';

const sizes = {
  sm: 'size-8 type-caption-strong',
  md: 'size-10 type-body-strong',
  lg: 'size-11 type-body-strong',
  xl: 'size-14 tablet:size-18 type-title-lg',
  preview: 'size-24 type-title-xl font-sans',
} as const;

type Props = {
  name?: string | null;
  /** The picture the DRep's metadata declares. */
  contentUrl?: unknown;
  /** Looks the picture up when the caller only knows who the DRep is. */
  drepId?: string | null;
  /** An already-local preview, such as a file being uploaded. */
  src?: string | null;
  size?: keyof typeof sizes;
  /** The name is already shown beside the avatar. */
  decorative?: boolean;
  /** Accessible text for the picture when there is no name to build it from. */
  alt?: string;
  kind?: 'drep' | 'automatic' | 'unavailable';
  className?: string;
};

function metadataPicture(document: unknown) {
  const body = (document as { body?: { image?: { contentUrl?: unknown } } })
    ?.body;
  return body?.image?.contentUrl;
}

export function DRepAvatar(props: Props) {
  const { contentUrl, drepId, src, kind = 'drep' } = props;
  return kind === 'drep' && !src && contentUrl === undefined && drepId ? (
    <LookedUpAvatar {...props} drepId={drepId} />
  ) : (
    <AvatarView {...props} />
  );
}

function LookedUpAvatar(props: Props & { drepId: string }) {
  const { metadata } = useGetDRepMetadataQuery(props.drepId, {
    staleTime: 60 * 60 * 1000,
  });
  return (
    <AvatarView {...props} contentUrl={metadataPicture(metadata) ?? null} />
  );
}

function AvatarView({
  name,
  contentUrl,
  src,
  size = 'md',
  decorative = false,
  alt,
  kind = 'drep',
  className,
}: Props) {
  const t = useTranslations('common');
  const picture =
    kind !== 'drep' ? undefined : src || drepPictureSrc(contentUrl);
  const [failed, setFailed] = useState<string>();
  const label = name?.trim() || null;
  const named = !decorative && label;
  const initials = label && !label.includes('…') ? drepInitials(label) : '—';
  const showPicture = picture && failed !== picture;

  return (
    <span
      data-drep-avatar={kind}
      aria-hidden={named || alt ? undefined : true}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden',
        sizes[size],
        kind === 'automatic'
          ? 'border-accent text-accent-text rounded-small border-2'
          : 'bg-surface-sunken text-text-secondary rounded-pill',
        className,
      )}
    >
      {kind === 'automatic' ? (
        '◇'
      ) : showPicture ? (
        // eslint-disable-next-line @next/next/no-img-element -- Proxied DRep media and local previews are not on the image optimizer's allow-list.
        <img
          src={picture}
          alt={named ? t('drepPictureAlt', { name: label }) : (alt ?? '')}
          className="size-full object-cover"
          onError={() => setFailed(picture)}
        />
      ) : (
        <span
          role={named ? 'img' : undefined}
          aria-label={named ? t('drepInitialsAlt', { name: label }) : undefined}
        >
          {kind === 'unavailable' ? '—' : initials}
        </span>
      )}
    </span>
  );
}
