'use client';
import { votingOptionLabel } from '@/lib/drepDisplay';
import { profileKind } from '@/components/profiles/profileStates';
import DRepProfileBar from '@/components/atoms/DrepProfileBar';
import DrepTabGroup from '@/components/atoms/DrepTabGroup';
import { useState } from 'react';
import { Box } from '@mui/material';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import NotFound from './not-found';
import RouteError from '../../error';
import Loading from './loading';
import BreadCrumbs from '@/components/molecules/BreadCrumbs';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useDirectoryReturn } from '@/hooks/useDirectoryReturn';

export default function Layout({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const { drepid } = useParams();
  const locale = useLocale();
  const { dRep, isDRepLoading, fetchError, refetch } = useGetSingleDRepQuery(
    drepid.toString(),
  );
  const ownership = useProfileOwnership(drepid.toString());
  const directory = useDirectoryReturn(drepid.toString());
  const currentUserIsDrepOwner =
    dRep?.drep_id &&
    profileKind(dRep) === 'drep' &&
    ownership.state === 'owner-claimed';

  if (isDRepLoading) return <Loading />;
  if (fetchError?.response?.status === 404)
    return <NotFound key={drepid.toString()} />;
  if (fetchError)
    return (
      <RouteError
        error={fetchError}
        reset={() => {
          void refetch();
        }}
      />
    );

  return (
    <Box>
      <BreadCrumbs
        crumbs={[
          {
            label: 'DReps',
            href: `/${locale}/dreps`,
          },
          {
            label: 'DReps List',
            href: `/${locale}${directory.href}`,
            onClick: directory.onClick,
          },
          {
            label: votingOptionLabel(dRep?.view) || `DRep (${drepid})`,
            href: `/${locale}/dreps/${drepid}`,
          },
        ]}
      />
      <Box className="flex">
        {currentUserIsDrepOwner && (
          <DRepProfileBar isOpen={isOpen} setIsOpen={setIsOpen} />
        )}
        <Box className="base_container my-5 flex h-full w-full flex-col shadow-sm">
          <Box className="sticky top-0 z-10 w-full bg-blue-50">
            <DrepTabGroup drepId={drepid as string} />
          </Box>
          {children}
        </Box>
      </Box>
    </Box>
  );
}
