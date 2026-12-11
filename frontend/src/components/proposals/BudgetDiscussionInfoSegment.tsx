'use client';
import React from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import MarkdownParser from '../atoms/MarkdownParser';

type BudgetDiscussionInfoSegmentProps = {
  question: string;
  answer: React.ReactNode;
  show?: boolean;
  isLoading?: boolean;
};

const BudgetDiscussionInfoSegment = ({
  question,
  answer,
  show = true,
  isLoading = false,
}: BudgetDiscussionInfoSegmentProps) => {
  if (!show) {
    return null;
  }

  const content =
    typeof answer === 'string' ? <MarkdownParser text={answer} /> : answer;
  return (
    <Box>
      <Typography className="text-primary-300 text-base leading-relaxed">
        {question}
      </Typography>
      <Box>
        {isLoading ? <Skeleton height={200} sx={{ m: 0, p: 0 }} /> : content}
      </Box>
    </Box>
  );
};

export default BudgetDiscussionInfoSegment;
