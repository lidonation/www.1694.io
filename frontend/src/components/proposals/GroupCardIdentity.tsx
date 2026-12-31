'use client';

import Image from 'next/image';
import { useState, type ReactNode, type Ref } from 'react';
import { logoPlate, type FundingGroup } from '@/lib/fundingGroups';
import { Badge } from '@/components/ui/Badge';
import { cx, focusRing } from '@/components/ui/classes';

/** Identity treatment shared by the process card and directory variant. */
export function GroupCardIdentity({
  logo,
  ownerless = false,
  name,
  kindLabel,
  headingLevel = 2,
  id,
  headingRef,
}: {
  logo?: FundingGroup['logo'];
  /** A record that nobody owns has no logo to stand in for. */
  ownerless?: boolean;
  name: ReactNode;
  kindLabel: string;
  headingLevel?: 1 | 2 | 3;
  id?: string;
  /** A page heading (level 1) takes focus when its route opens. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const [failedFor, setFailedFor] = useState<string>();
  const logoKey = logo ? `${logo.light}|${logo.dark}|${logo.icon}` : undefined;
  const Heading = `h${headingLevel}` as const;
  const focusable = headingRef !== undefined;
  const image = (logo: NonNullable<FundingGroup['logo']>, dark: boolean) => (
    <span
      data-theme={dark ? 'dark' : logoPlate(logo.lightTreatment)}
      className="bg-surface-raised flex h-10 items-center"
    >
      {logo.icon && (
        <Image
          unoptimized
          width={40}
          height={40}
          src={logo.icon}
          alt=""
          onError={() => setFailedFor(logoKey)}
          className="tablet:hidden h-auto max-h-10 max-w-10 object-contain"
        />
      )}
      <Image
        unoptimized
        width={160}
        height={40}
        src={dark ? logo.dark : logo.light}
        alt=""
        onError={() => setFailedFor(logoKey)}
        className={`h-auto max-h-10 max-w-40 object-contain ${logo.icon ? 'tablet:block hidden' : ''}`}
      />
    </span>
  );
  return (
    <div className="gap-space-4 flex min-w-0 flex-wrap items-center">
      {!ownerless && (
        <span
          className="rounded-small flex h-10 max-w-40 shrink-0 items-center overflow-hidden"
          aria-hidden="true"
        >
          {logo && failedFor !== logoKey ? (
            <>
              <span className="flex [[data-theme=dark]_&]:hidden">
                {image(logo, false)}
              </span>
              <span className="hidden [[data-theme=dark]_&]:flex">
                {image(logo, true)}
              </span>
            </>
          ) : (
            <span
              data-logo-placeholder
              className="bg-surface-sunken border-border-subtle rounded-small size-10 border"
            />
          )}
        </span>
      )}
      <Heading
        id={id}
        ref={headingRef}
        tabIndex={focusable ? -1 : undefined}
        className={cx(
          headingLevel === 1 ? 'type-title-xl' : 'type-title-md',
          'min-w-0 wrap-anywhere',
          focusable && focusRing,
        )}
      >
        {name}
      </Heading>
      <Badge kind="neutral">{kindLabel}</Badge>
    </div>
  );
}
