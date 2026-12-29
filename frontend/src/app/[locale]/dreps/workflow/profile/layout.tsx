'use client';
import SetupProgressBar from '@/components/atoms/SetupProgressBar';
import React, { useEffect, useEffectEvent, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useProfileUnsavedChanges } from '@/hooks/useProfileUnsavedChanges';
import BreadCrumbs from '@/components/molecules/BreadCrumbs';
import { useWallet } from '@/context/globalContext';
import { ProfileEditAccess } from '@/components/ownership/ProfileEditAccess';

interface Props {
  children?: React.ReactNode;
}

const Layout = ({ children }: Props) => {
  const resultText = useTranslations('profileSubmission');
  const {
    wallet: { dRepIdBech32 },
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32 },
    },
    setUserInfo,
  } = useWallet();
  // Only the first new-profile render starts the claim; a ref avoids a re-render.
  const hasStartedClaim = useRef(false);
  const updateUser = useEffectEvent(setUserInfo);
  const currentLocale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (pathname.endsWith('/update/step3'))
      router.replace(
        `/${currentLocale}/dreps/workflow/profile/update/step1#profile-links`,
      );
  }, [pathname, currentLocale, router]);

  const guardEvents = useProfileUnsavedChanges(
    !pathname.includes('/profile/success') &&
      !pathname.includes('/update/step1'),
    dRepIDToClaimBech32,
  );

  useEffect(() => {
    const isInDrepWorkflow =
      pathname.includes(`/${currentLocale}/dreps/workflow/profile/new`) ||
      pathname.includes(`/${currentLocale}/dreps/workflow/profile/update`);

    switch (true) {
      case pathname.includes(`/${currentLocale}/dreps/workflow/profile/new`) &&
        !hasStartedClaim.current: {
        hasStartedClaim.current = true;
        const timer = setTimeout(() => {
          updateUser({
            dRepClaimInfo: {
              isCurrentlyClaiming: 'yes',
            },
          });
        }, 250);
        return () => {
          clearTimeout(timer);
          hasStartedClaim.current = false;
        };
      }
      case !isInDrepWorkflow:
        hasStartedClaim.current = false;
        updateUser({
          dRepClaimInfo: {
            isCurrentlyClaiming: 'no',
          },
        });
        break;
      default:
        break;
    }
  }, [pathname, currentLocale]);

  const generateCrumbs = () => {
    const pathSegments = pathname
      .split('/')
      .filter(
        (segment) =>
          segment !== '' &&
          segment !== currentLocale &&
          segment !== 'workflow' &&
          !/^step\d+$/.test(segment),
      );

    const crumbs = [];
    const customUrls = {
      dreps: `/${currentLocale}/dreps`,
      profile: `/${currentLocale}/dreps/${dRepIDToClaimBech32 || dRepIdBech32}`,
      new: `/${currentLocale}/dreps/workflow/profile/new`,
      update: `/${currentLocale}/dreps/workflow/profile/update/step1`,
      success: `/${currentLocale}/dreps/workflow/profile/success`,
    };

    for (let i = 0; i < pathSegments.length; i++) {
      const segment = pathSegments[i];
      let label = segment.charAt(0).toUpperCase() + segment.slice(1);

      if (segment === 'dreps') label = 'DReps';
      if (segment === 'profile') label = 'DRep';
      if (segment === 'new') label = 'New';
      if (segment === 'update') label = 'Update';
      if (segment === 'success') label = resultText('title');
      if (
        segment === 'new' &&
        crumbs.length > 0 &&
        crumbs[crumbs.length - 1].label === 'DRep'
      ) {
        crumbs.pop();
      }

      crumbs.push({
        label,
        href: customUrls[segment] || pathname,
      });
    }

    return crumbs;
  };

  const crumbs = generateCrumbs();

  return (
    <div {...(!pathname.includes('/update/step1') ? guardEvents : {})}>
      <BreadCrumbs crumbs={crumbs} />
      <div className="bg-surface-raised text-text-primary mt-space-4 px-space-2 py-space-5 lg:px-space-5">
        <div className="gap-space-2 flex w-full flex-col items-center justify-center">
          {pathname !== `/${currentLocale}/dreps/workflow/profile/success` && (
            <SetupProgressBar />
          )}
          {pathname.includes('/profile/update/') ? (
            <ProfileEditAccess>{children}</ProfileEditAccess>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
};

export default Layout;
