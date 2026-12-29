'use client';
import React from 'react';
import { Box, Skeleton } from '@mui/material';
import PollResultsSkeleton from './PollResultsSkeleton';

const ProposalIdentityLoader = () => {
  return (
    <Box className="p-space-5 rounded-medium bg-white shadow-sm">
      <Skeleton variant="text" width="75%" height={40} />
      <Box className="mt-space-2 mb-space-3 flex items-center">
        <Skeleton variant="text" width={120} height={20} />
        <span className="mx-space-3 text-gray-400">•</span>
        <Skeleton variant="text" width={120} height={20} />
        <span className="mx-space-3 text-gray-400">•</span>
        <Skeleton variant="text" width={120} height={20} />
      </Box>
      <PollResultsSkeleton />
      <Box className="gap-space-5 py-space-3 flex items-center border-t">
        <Skeleton variant="text" width={120} height={28} />
        <Skeleton variant="text" width={120} height={28} />
        <Skeleton variant="text" width={120} height={28} />
      </Box>
    </Box>
  );
};

export default ProposalIdentityLoader;
