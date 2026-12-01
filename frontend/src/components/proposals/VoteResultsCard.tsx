'use client';
import {
  AdaAmount,
  TimeOfDay,
  DateValue,
} from '@/components/formatting/Values';
import ThumbUp from '@mui/icons-material/ThumbUp';
import ThumbDown from '@mui/icons-material/ThumbDown';
import { Box, Button, Typography } from '@mui/material';
import { scrollToElement } from '@/lib';
import { useTranslations } from 'next-intl';
import { useProposalPollTally } from '@/hooks/useProposalPollTally';
import { KeyboardArrowDown, KeyboardArrowUp } from '@mui/icons-material';
import { useState } from 'react';
import DRepVoteCard from './DRepVoteCard';
import PollResultsSkeleton from '../Loaders/PollResultsSkeleton';
import Link from 'next/link';

type VoteResultsCardProps = {
  poll: any;
  showFullDetails?: boolean;
  isPollLoading?: boolean;
};

export default function VoteResultsCard({
  poll,
  showFullDetails = true,
  isPollLoading,
}: VoteResultsCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const proposalId = poll?.[0]?.attributes?.bd_proposal_id;
  const {
    data: tally,
    isLoading,
    isError,
  } = useProposalPollTally(
    proposalId === null || proposalId === undefined
      ? undefined
      : String(proposalId),
  );
  const t = useTranslations('BudgetPollTally');
  const voteData = tally
    ? {
        totalYesPower: tally.yes.powerAda,
        totalNoPower: tally.no.powerAda,
        totalVotingPower: tally.totalPowerAda,
        drepList:
          tally.responders?.map((r) => ({
            hashRaw: r.id,
            view: r.drepId,
            givenName: r.drepId,
            votingPower: r.powerAda,
            share: r.sharePercent,
            votedAt: r.createdAt,
            voteType: r.vote ? 'YES' : 'NO',
          })) ?? [],
      }
    : undefined;

  const pollData = poll?.[0]?.attributes;

  if (isLoading || isPollLoading) {
    return <PollResultsSkeleton />;
  }

  if (isError || !tally) return <p>{t('unavailable')}</p>;
  const yesCount = tally.yes.count;
  const noCount = tally.no.count;
  const totalVotes = yesCount + noCount;
  const yesPercentage = tally.yes.sharePercent;
  const noPercentage = tally.no.sharePercent;
  const yesLabel = yesPercentage === null ? 'Unknown' : `${yesPercentage}%`;
  const noLabel = noPercentage === null ? 'Unknown' : `${noPercentage}%`;
  const formatVotingPower = (power: string | null | undefined) =>
    power === null || power === undefined ? (
      'Unknown'
    ) : (
      <AdaAmount value={power} />
    );

  return (
    <Box>
      {tally.state === 'pending' && <p>{t('pending')}</p>}
      <p>{t('knownOnly')}</p>
      <p>
        {t('yesUnknown')}: <span>{tally.yes.unknownPowerCount}</span>;{' '}
        {t('noUnknown')}: <span>{tally.no.unknownPowerCount}</span>
      </p>
      {showFullDetails && (
        <Box className="mb-4 flex items-center justify-between">
          <Box>
            <h2 className="text-xl font-semibold">Poll Results</h2>
            <p className="text-lg leading-relaxed text-gray-500">
              Do you support this proposal to be included in the next Cardano
              Budget?
            </p>
          </Box>
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${pollData?.is_poll_active ? 'text-primary-300 bg-blue-100' : 'bg-gray-100 text-gray-800'}`}
          >
            {pollData?.is_poll_active ? 'Active' : 'Closed'}
          </span>
        </Box>
      )}

      <Box className="mb-6">
        <Box className="mb-1 flex justify-between">
          <p className="text-sm font-medium text-gray-700">
            {`${totalVotes} total vote(s)`}
          </p>
        </Box>

        <Box className="mb-1 h-3 w-full rounded-full bg-gray-200">
          <Box
            className="bg-primary-300 h-3 rounded-full"
            style={{
              width: yesPercentage === null ? '0%' : `${yesPercentage}%`,
            }}
          ></Box>
        </Box>

        <Box className="flex items-center justify-between gap-4">
          <Box className="flex items-center">
            <Box className="mr-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-100">
              <ThumbUp sx={{ fontSize: 14 }} className="text-primary-300" />
            </Box>
            <Box>
              <p className="text-sm font-semibold text-gray-700">Yes</p>
              <Typography sx={{ fontSize: 14 }} className="text-gray-700">
                {yesCount} -{' '}
                <Typography
                  component="span"
                  className="text-gray-400"
                  sx={{ fontSize: 14 }}
                >
                  <Typography
                    component="span"
                    className="text-black"
                    sx={{ fontWeight: 600, fontSize: 14 }}
                  >
                    {formatVotingPower(voteData?.totalYesPower)}
                  </Typography>
                  ({yesLabel})
                </Typography>
              </Typography>
            </Box>
          </Box>

          <Box className="flex items-center">
            <Box className="mr-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-100">
              <ThumbDown sx={{ fontSize: 14 }} className="text-red-600" />
            </Box>
            <Box>
              <p className="text-sm font-semibold text-gray-700">No</p>
              <p className="text-gray-700">
                {noCount} -{' '}
                <span className="text-sm text-gray-400">
                  <span className="font-bold text-black">
                    {formatVotingPower(voteData?.totalNoPower)}
                  </span>
                  ({noLabel})
                </span>
              </p>
            </Box>
          </Box>
        </Box>
        {showFullDetails &&
          isExpanded &&
          (!voteData || voteData?.drepList?.length <= 0) && (
            <Typography className="p-2 text-center text-lg text-gray-500">
              No related votes found!
            </Typography>
          )}
        {showFullDetails && isExpanded && !!voteData?.totalVotingPower && (
          <Box className="p-2 text-center transition-all">
            <Typography sx={{ fontSize: 14 }} className="text-gray-500">
              Total Participate Stake
            </Typography>
            <Typography sx={{ fontSize: 24 }}>
              {formatVotingPower(voteData?.totalVotingPower)}
            </Typography>
          </Box>
        )}
        {showFullDetails && isExpanded && voteData?.drepList?.length > 0 && (
          <Box className="divide-y transition-all">
            {voteData?.drepList.map((dRep) => (
              <DRepVoteCard
                key={dRep?.hashRaw}
                name={dRep?.givenName}
                drepId={dRep?.view}
                influence={dRep?.share}
                votingPower={formatVotingPower(dRep?.votingPower)}
                voteTime={
                  <>
                    <DateValue value={dRep?.votedAt} /> ·{' '}
                    <TimeOfDay value={dRep?.votedAt} />
                  </>
                }
                isPositive={dRep?.voteType === 'YES' ? true : false}
                vote={dRep?.voteType}
              />
            ))}
          </Box>
        )}
        <Box className="text-center">
          {!showFullDetails && (
            <Link
              href="#vote-results"
              onClick={(event) => scrollToElement(event, 'vote-results')}
            >
              <Button variant="text">
                View Poll Results
                <KeyboardArrowDown />
              </Button>
            </Link>
          )}
          {showFullDetails && (
            <Button variant="text" onClick={() => setIsExpanded(!isExpanded)}>
              {isExpanded ? 'Minimize Breakdown' : 'Expand Breakdown'}
              {isExpanded ? <KeyboardArrowUp /> : <KeyboardArrowDown />}
            </Button>
          )}
        </Box>
      </Box>

      <Box className="border-t border-gray-200 pt-4">
        {showFullDetails && (
          <p className="text-sm text-gray-500">
            Created: {<DateValue value={pollData?.createdAt} />}
          </p>
        )}
      </Box>
    </Box>
  );
}
