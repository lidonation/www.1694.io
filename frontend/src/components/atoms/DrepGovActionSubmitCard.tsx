'use client';
import { DateValue } from '@/components/formatting/Values';
import { GovernanceLinks } from '@/components/ui/ExternalLink';
import { useGetProposalsQuery } from '@/hooks/useGetProposalByHashQuery';
import { useEpochParamsQuery } from '@/hooks/useEpochParamsQuery';
import { useWallet } from '@/context/globalContext';
import { getLifecycleStatus } from '@/lib/governanceThresholds';
import { referenceType } from '@/lib/governanceReference';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { useGovernanceTallyQuery } from '@/hooks/useGovernanceTallyQuery';
import GovernanceMetaRow from '@/components/atoms/GovernanceMetaRow';
import React from 'react';

const TYPE_CONFIG: Record<
  string,
  { cls: string; icon: string; label: string }
> = {
  protocolparameter: {
    cls: 'bg-secondary-100 text-secondary-400',
    icon: '/svgs/exchange.svg',
    label: 'Protocol Parameters',
  },
  info: {
    cls: 'bg-primary-100 text-primary-400',
    icon: '/svgs/info-circle.svg',
    label: 'Info',
  },
  hardfork: {
    cls: 'bg-complementary-100 text-complementary-400',
    icon: '/svgs/status-change.svg',
    label: 'Hard Fork',
  },
  newconstitution: {
    cls: 'bg-general-100 text-general-400',
    icon: '/svgs/notebook.svg',
    label: 'New Constitution',
  },
  updatecommittee: {
    cls: 'bg-extra_gray text-primary-400',
    icon: '/svgs/users-group.svg',
    label: 'Update Committee',
  },
  noconfidence: {
    cls: 'bg-red-50 text-red-600',
    icon: '/svgs/info-circle.svg',
    label: 'No Confidence',
  },
  treasury: {
    cls: 'bg-secondary-100 text-secondary-400',
    icon: '/svgs/exchange.svg',
    label: 'Treasury Withdrawal',
  },
};

function getTypeConfig(actionType: string | null | undefined) {
  if (!actionType) return null;
  const key = actionType.toLowerCase().replace(/[_\s]/g, '');
  for (const [pattern, cfg] of Object.entries(TYPE_CONFIG)) {
    if (key.includes(pattern)) return cfg;
  }
  return null;
}

const SkeletonLoader = () => (
  <div className="gap-space-3 p-space-4 rounded-large flex animate-pulse flex-col border border-gray-100 bg-white shadow-sm">
    <div className="rounded-small h-4 w-2/3 bg-gray-200" />
    <div className="rounded-small h-3 w-1/3 bg-gray-200" />
    <div className="rounded-small h-3 w-1/2 bg-gray-200" />
  </div>
);

const NotFoundState = () => (
  <div className="gap-space-2 p-space-4 rounded-large flex flex-col border border-red-200 bg-white">
    <p className="text-sm font-medium text-red-500">Proposal not found</p>
  </div>
);

const DrepGovActionSubmitCard = ({
  actionTypeParam = '',
  hash = '',
  item,
}: {
  actionTypeParam?: string;
  hash?: string;
  item?: any;
}) => {
  const { Proposals, isProposalsLoading } = useGetProposalsQuery({
    hashQueryString: hash,
  });
  const { epochParams } = useEpochParamsQuery();
  const { latestEpoch } = useWallet();

  const fetchedProposal = Proposals?.[0];
  const cardData = fetchedProposal ?? item;
  const actionType = fetchedProposal
    ? fetchedProposal.governanceType ||
      fetchedProposal.description?.tag?.toLowerCase() ||
      ''
    : actionTypeParam;

  const typeCfg = getTypeConfig(actionType);

  const lifecycleStatus = getLifecycleStatus(
    {
      ratified_epoch: cardData?.ratifiedEpoch ?? null,
      enacted_epoch: cardData?.enactedEpoch ?? null,
      expired_epoch: cardData?.expiredEpoch ?? null,
      dropped_epoch: cardData?.droppedEpoch ?? null,
      expiration_epoch: cardData?.expirationEpoch ?? null,
    },
    latestEpoch,
  );

  const { data: tally } = useGovernanceTallyQuery(fetchedProposal?.id);

  if (isProposalsLoading) return <SkeletonLoader />;
  if (!cardData) return <NotFoundState />;

  const date = cardData?.blockTime || cardData?.prop_inception_time;

  return (
    <div className="gap-space-3 p-space-4 rounded-large flex w-full flex-col border border-gray-100 bg-white shadow-sm">
      {/* Header: type chip + date */}
      <div className="flex items-center justify-between">
        {typeCfg ? (
          <span
            className={`gap-space-2 px-space-3 py-space-1 rounded-pill inline-flex items-center text-[10px] font-medium ${typeCfg.cls}`}
          >
            <img src={typeCfg.icon} className="h-3 w-3" alt="" />
            {typeCfg.label}
          </span>
        ) : (
          <span className="px-space-3 py-space-1 rounded-pill inline-flex items-center bg-gray-100 text-[10px] font-medium text-gray-600">
            Governance Action
          </span>
        )}
        {date && (
          <p className="text-[10px] text-gray-400">
            <DateValue value={date} />
          </p>
        )}
      </div>

      {/* Action name */}
      <p className="text-titles text-sm leading-snug font-semibold">
        {typeCfg?.label || actionType || 'Governance Action'}
      </p>

      <GovernanceMetaRow
        status={lifecycleStatus}
        expirationEpoch={cardData?.expirationEpoch ?? null}
        govActionLifetime={epochParams?.gov_action_lifetime ?? null}
      />

      <GovernanceTallyRows
        tally={tally}
        infoAction={
          referenceType(cardData?.governanceType || actionType) ===
          'info_action'
        }
      />

      {/* Footer link */}
      <GovernanceLinks
        id={{ id: hash || cardData?.txHash || '', index: 0 }}
        title={cardData?.title}
        single
      />
    </div>
  );
};

export default DrepGovActionSubmitCard;
