'use client';
import { Box, Skeleton, Typography } from '@mui/material';
import React from 'react';
import { CxProposalsMetrics } from '../../../types/api';

type CatalystParticipationProps = {
  metrics: CxProposalsMetrics;
  isLoading: boolean;
};
const CatalystParticipation = ({
  metrics,
  isLoading,
}: CatalystParticipationProps) => {
  if (isLoading) {
    return (
      <Box className="py-space-6 mx-auto w-full max-w-4xl">
        <h2 className="mb-space-5 text-center text-xl font-semibold">
          Catalyst Participation:
        </h2>

        <Box className="rounded-large overflow-hidden border border-blue-100">
          <Box className="grid grid-cols-1 divide-y divide-blue-100">
            <Box className="px-space-3 py-space-1">
              <Skeleton height={42} />
            </Box>
            <Box className="px-space-3 py-space-1">
              <Skeleton height={42} />
            </Box>
          </Box>
        </Box>
      </Box>
    );
  }
  return (
    <Box className="py-space-6 mx-auto w-full">
      <h2 className="mb-space-5 text-center text-xl font-semibold">
        Catalyst Participation:
      </h2>

      {!metrics || typeof metrics === 'undefined' || !metrics?.proposals ? (
        <Box className="px-space-3 py-space-2 rounded-large overflow-hidden border border-blue-100 text-center">
          <Typography variant="subtitle2" sx={{ fontWeight: 'semi-bold' }}>
            Unknown
          </Typography>
        </Box>
      ) : (
        <Box className="rounded-large overflow-hidden border border-blue-100">
          <Box className="grid grid-cols-1 divide-y divide-blue-100">
            <Box className="gap-space-2 px-space-3 py-space-2 flex items-center justify-center">
              <Box className="text-sm text-gray-900">
                <span className="font-semibold">Funded</span>
                <span className="text-gray-500">/Total Proposals:</span>
              </Box>
              <Box className="px-space-3 py-space-1 rounded-medium bg-gray-100 text-base">
                <span>{metrics.funded_proposals}</span>
                <span>/{metrics.proposals}</span>
              </Box>
            </Box>

            <Box className="gap-space-2 px-space-3 py-space-2 flex items-center justify-center">
              <Box className="text-sm text-gray-900">
                <span className="font-medium">Completed</span>
                <span className="text-gray-500">/Outstanding Proposals</span>
              </Box>
              <Box className="px-space-3 py-space-1 rounded-medium bg-gray-100 text-base">
                <span>{metrics.completed_proposals}</span>
                <span>/{metrics.outstanding_proposals}</span>
              </Box>
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default CatalystParticipation;
