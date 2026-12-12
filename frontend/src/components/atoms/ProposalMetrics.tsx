'use client';
import React from 'react';
import { MetricsCard } from './ProposalMetricsCard';
import { useGetProposalMetricsQuery } from '@/hooks/useGetProposalMetricsQuery';

const EMPTY_PROPOSAL_METRICS = {
  totalProposals: 0,
  totalAda: null,
  meanUsdToAdaConversionRate: null,
  medianUsdToAdaConversionRate: null,
  modeUsdToAdaConversionRate: null,
  intersectNamedAdministrator: null,
};

const ProposalMetrics = ({
  search = '',
  categories = [],
  committees = [],
}: {
  search?: string;
  categories?: string[];
  committees?: string[];
}) => {
  const { proposalMetrics: fetchedMetrics, isProposalMetricsLoading } =
    useGetProposalMetricsQuery(search, categories, committees);
  const metrics =
    !isProposalMetricsLoading && fetchedMetrics
      ? fetchedMetrics
      : EMPTY_PROPOSAL_METRICS;

  return (
    <div className="proposal_metrics mb-3 w-auto divide-y divide-gray-200">
      <div className="grid grid-cols-3 divide-x divide-gray-200">
        <div className="p-1">
          <MetricsCard
            value={metrics.totalProposals}
            label="Total Proposals"
            isLoading={isProposalMetricsLoading}
          />
        </div>
        <div className="p-1">
          <MetricsCard
            value={parseFloat(metrics.intersectNamedAdministrator)}
            label="Intersect Named Administrator"
            isLoading={isProposalMetricsLoading}
          />
        </div>
        <div className="p-1">
          <MetricsCard
            value={parseFloat(metrics.totalAda)}
            label="Total Ada Requested in ₳"
            isMillion
            isLoading={isProposalMetricsLoading}
          />
        </div>
      </div>
      <div className="grid grid-cols-3 divide-x divide-gray-200">
        <div className="p-1">
          <MetricsCard
            value={parseFloat(metrics.meanUsdToAdaConversionRate)}
            label="Mean USD/₳ Rate"
            isLoading={isProposalMetricsLoading}
          />
        </div>
        <div className="p-1">
          <MetricsCard
            value={parseFloat(metrics.medianUsdToAdaConversionRate)}
            label="Median USD/₳ Rate"
            isLoading={isProposalMetricsLoading}
          />
        </div>
        <div className="p-1">
          <MetricsCard
            value={parseFloat(metrics.modeUsdToAdaConversionRate)}
            label="Mode USD/₳ Rate"
            isLoading={isProposalMetricsLoading}
          />
        </div>
      </div>
    </div>
  );
};

export default ProposalMetrics;
