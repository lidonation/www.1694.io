'use client';
import { Box } from '@mui/material';
import { useParams, useSearchParams } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import Loading from '../loading';
import { useGetDRepGovActionsVotesQuery } from '@/hooks/useGetDRepGovActionsVotesQuery';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { drepVoteReference } from '@/lib/governanceReference';
import Pagination from '@/components/molecules/Pagination';
import RecordsNotFound from '@/components/atoms/RecordsNotFound';

function page() {
  const { drepid } = useParams();
  const [currentPage, setCurrentPage] = useState(1);
  const searchParams = useSearchParams();

  useEffect(() => {
    setCurrentPage(Number(searchParams.get('page') || 1));
  }, [searchParams]);

  const { govActions, isGovActionsLoading } = useGetDRepGovActionsVotesQuery(
    drepid.toString(),
    currentPage,
    5,
  );

  if (isGovActionsLoading) {
    return <Loading />;
  }

  return (
    <Box className="min-h-screen bg-white p-5">
      <h2 className="text-3xl font-bold">Voting History</h2>
      <Box className="my-5">
        {govActions && govActions?.data?.length > 0 ? (
          <div className="flex flex-col gap-3">
            {govActions.data.map((action) => {
              const reference = drepVoteReference(action);
              const muted = action.vote === 'Did not vote';
              return (
                <GovernanceReferenceCard
                  key={action.gov_action_proposal_id}
                  reference={reference}
                  tally={
                    <GovernanceTallyRows
                      tally={action}
                      infoAction={reference.type === 'info_action'}
                      muted={muted}
                    />
                  }
                  muted={muted}
                />
              );
            })}
          </div>
        ) : (
          <RecordsNotFound message="No governance actions found related to this DRep." />
        )}
      </Box>
      {!isGovActionsLoading &&
        govActions?.data &&
        govActions?.data.length > 0 && (
          <Box className="flex justify-end">
            <Pagination
              currentPage={govActions.currentPage}
              totalPages={govActions.totalPages}
              totalItems={govActions.totalItems}
              dataType="Governance Actions"
            />
          </Box>
        )}
    </Box>
  );
}

export default page;
