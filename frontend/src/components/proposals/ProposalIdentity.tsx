'use client';
import { DateValue } from '@/components/formatting/Values';
import React from 'react';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlined';
import ProposalIdentityLoader from '../Loaders/ProposalIdentityLoader';
import Link from 'next/link';
import { Box } from '@mui/material';
import { scrollToElement } from '@/lib';
import VoteResultsCard from './VoteResultsCard';

type ProposalIdentityProps = {
  proposal: any;
  isProposalLoading?: boolean;
  poll: any;
  isPollLoading?: boolean;
};

function ProposalIdentity({
  proposal,
  isProposalLoading,
  poll,
  isPollLoading,
}: ProposalIdentityProps) {
  if (isProposalLoading) {
    return <ProposalIdentityLoader />;
  }

  const hasProposal = Boolean(
    proposal?.attributes?.bd_proposal_detail?.data?.attributes?.proposal_name,
  );
  const title =
    proposal?.attributes?.bd_proposal_detail?.data?.attributes?.proposal_name ||
    'Proposal unavailable';
  const author =
    proposal?.attributes?.creator?.data?.attributes?.govtool_username;
  const category =
    proposal?.attributes?.bd_psapb?.data?.attributes?.type_name?.data
      ?.attributes?.type_name || '-';
  const comments = proposal?.attributes?.prop_comments_number || 0;

  return (
    <Box className="p-space-5 rounded-medium bg-white shadow-sm">
      <Box className="mb-space-4">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <Box className="mt-space-2 flex flex-col items-center text-sm text-gray-600 sm:flex-row">
          {author && (
            <p className="font-medium">
              Author: <span className="text-base">@{author}</span>
            </p>
          )}
          <span className="mx-space-3 text-gray-400">•</span>
          <p className="">
            Proposed on:{' '}
            <span className="text-base">
              {<DateValue value={proposal?.attributes?.createdAt} />}
            </span>
          </p>
          <span className="mx-space-3 text-gray-400">•</span>
          <p>
            Category: <span className="text-base">{category}</span>
          </p>
        </Box>
      </Box>

      <Box className="pt-space-2">
        {hasProposal && poll ? (
          <VoteResultsCard
            poll={poll}
            group={proposal?.record?.group ?? proposal?.group}
            isPollLoading={isPollLoading || isProposalLoading}
          />
        ) : (
          <Box className="p-space-4 rounded-medium border border-gray-200 text-sm text-gray-600">
            {isProposalLoading || isPollLoading
              ? 'Loading poll results...'
              : 'Poll results are currently unavailable.'}
          </Box>
        )}
      </Box>

      <Box className="gap-space-5 flex flex-wrap items-center text-sm">
        <Box className="gap-space-1 flex items-center text-gray-700">
          <AccessTimeIcon fontSize="small" />
          <span>
            Last Edited: {<DateValue value={proposal?.attributes?.updatedAt} />}
          </span>
        </Box>
        <Link
          href="#comments"
          onClick={(event) => scrollToElement(event, 'comments')}
          className="hover:text-primary-300 gap-space-1 flex items-center text-gray-700"
        >
          <ChatBubbleOutlineIcon fontSize="small" />
          <span>{comments} Comments</span>
        </Link>
        <Box className="gap-space-1 flex items-center text-gray-700">
          <p>Status</p>
          <span className="text-primary-300 px-space-3 py-space-1 rounded-pill inline-flex items-center bg-blue-100 text-sm font-medium">
            {proposal?.attributes?.is_active ? 'Active' : 'Inactive'}
          </span>
        </Box>
      </Box>
    </Box>
  );
}

export default ProposalIdentity;
