'use client';
import { TableContainer } from '@mui/material';
import React from 'react';
import { MetricCard } from './DRepMetricCard';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';

const EMPTY_METRICS = {
  totalRegisteredDReps: 0,
  totalActiveDReps: 0,
  totalGovernanceActions: 0,
  totalVotingPower: 0,
  totalRegisteredStakeAddresses: 0,
  totalLiveStake: 0,
  totalProposals: 0,
};

const DRepsMetrics = () => {
  const { metrics: fetchedMetrics, isMetricsLoading } = useGetMetricsQuery();
  const metrics =
    !isMetricsLoading && fetchedMetrics
      ? {
          ...fetchedMetrics,
          totalProposals: fetchedMetrics.totalProposals ?? 0,
        }
      : EMPTY_METRICS;

  return (
    <TableContainer
      className="drep_metrics"
      style={{ width: 'auto', overflowX: 'visible' }}
    >
      <table className="w-auto">
        <tbody>
          <tr className="flex">
            <MetricCard
              value={metrics.totalRegisteredDReps}
              label="Total Registered DReps"
              isLoading={isMetricsLoading}
            />
            <MetricCard
              value={metrics.totalActiveDReps}
              label="Total Active DReps"
              isLoading={isMetricsLoading}
            />
            <MetricCard
              value={metrics.totalProposals ?? 0}
              label="Total Governance Actions"
              isLoading={isMetricsLoading}
            />
          </tr>
          <tr className="flex">
            <MetricCard
              value={metrics.totalVotingPower}
              label="Total Voting Power in ₳"
              isLoading={isMetricsLoading}
            />
            <MetricCard
              value={metrics.totalLiveStake}
              label="Total Live Stake in ₳"
              isLoading={isMetricsLoading}
            />
            <MetricCard
              value={metrics.totalRegisteredStakeAddresses}
              label="Total Registered Stake Addresses"
              isLoading={isMetricsLoading}
            />
          </tr>
        </tbody>
      </table>
    </TableContainer>
  );
};

export default DRepsMetrics;
