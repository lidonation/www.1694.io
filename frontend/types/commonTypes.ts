export interface StakeKeys {
  stakeKey?: string;
  stakeKeyBech32?: string;
}

export type JSONValue =
  | string
  | number
  | boolean
  | null
  | { [property: string]: JSONValue }
  | JSONValue[];
export enum MetadataStandard {
  CIP100 = 'CIP100',
  CIP119 = 'CIP119',
}

export type DRepMetadata = {
  givenName: {} | string;
  email?: {} | string;
  bio?: {} | string;
  objectives?: {} | string;
  motivations?: {} | string;
  qualifications?: {} | string;
  references: any[];
  image?: {
    contentUrl: string;
    sha256: string;
  };
  paymentAddress?: string;
};
export type MetadataSaveResponse = {
  deletedAt: string;
  id: number;
  createdAt: string;
  updatedAt: string;
  name: string;
  hash: string;
  content: string;
};
export type IPFSResponse = {
  name: string;
  ipfs_hash: string;
  size: number;
};
export type NotificationType = 'info' | 'warning' | 'error';
export type NoticeLine = {
  text: string;
  values: Record<string, string | number>;
  links?: Record<string, string>;
};
/** A notice's kind, values and links, worded in the reader's language (`noticeContent.ts`). */
export type NoticeContent = {
  kind: string;
  values: Record<string, string | number>;
  links?: Record<string, string>;
  /** Facts listed under the message, worded by `<kind>.<text>`; `values` apply here too. */
  lines?: NoticeLine[];
  /** A list; the `hidden` ones not stored are counted in a line that links to `all`. */
  items?: { list: NoticeLine[]; hidden: number; all: string };
};
export type Notification = {
  id: number;
  title: string;
  message: string;
  type: NotificationType;
  createdAt: Date;
  epoch?: number | null;
  isRead: boolean;
  isArchived: boolean;
  deletedAt: Date;
  isPersistent: boolean;
  recipient: string;
  /** A followed DRep's vote: the DRep ID and `<tx>#<index>` it voted on. */
  followedDrep?: string | null;
  followedAction?: string | null;
  /** Absent on notices written before they were stored by kind. */
  content?: NoticeContent | null;
};
/** The freshness fields an analytics frame or source line reads from metrics. */
export type MetricsFreshness = Pick<
  Metrics,
  'epoch' | 'chainEpoch' | 'updatedAt' | 'gatewayStale'
>;
export type Metrics = {
  votingPowerConcentration?: {
    top10: number;
    top25: number;
    top50: number;
    top100: number;
  };
  drepTurnout?: {
    percentage: number | null;
    actionCount: number;
    windowEpochs: 6;
    denominator: 'epoch_snapshot' | 'current' | 'mixed' | 'unavailable';
    voteCount: number;
    storedPowerVoteCount: number;
    missingPowerVoteCount: number;
  };
  votingPower?: {
    delegatedToDReps: number;
    alwaysAbstain: number;
    alwaysNoConfidence: number;
    total: number;
  };
  liveProposals?: number | null;
  treasury?: {
    withdrawn: number | null;
    balance: number | null;
    epoch: number | null;
  };
  epoch?: number | null;
  updatedAt?: string | null;
  chainEpoch?: number | null;
  /** The gateway answered from a db-sync tip more than 15 minutes old. */
  gatewayStale?: boolean;
  totalRegisteredDReps: number;
  totalLiveStake: number | null;
  totalLiveStakeAsOf?: string;
  totalLiveStakeAlwaysAbstainSnapshot?: {
    lovelace: string;
    epoch: number;
  } | null;
  totalActiveDReps: number;
  totalVotingPower: number;
  /** Addresses delegating to DReps (distinct index rows, possibly automatic options). */
  totalRegisteredStakeAddresses: number;
  totalProposals?: number;
};

export interface ProposalMetrics {
  totalProposals: number;
  totalAda: number;
  meanUsdToAdaConversionRate: number;
  medianUsdToAdaConversionRate: number;
  modeUsdToAdaConversionRate: number;
  intersectNamedAdministrator: number;
}
export interface ProposalAnimatedMetricProps {
  value: number;
  isAda?: boolean;
  isPercentage?: boolean;
  isBillion?: boolean;
  isMillion?: boolean;
  isThousand?: boolean;
  duration?: number;
  isLoading?: boolean;
  search?: string;
}

export interface ProposalMetricsCardProps {
  value: number;
  label: string;
  isAda?: boolean;
  isPercentage?: boolean;
  isBillion?: boolean;
  isMillion?: boolean;
  isThousand?: boolean;
  tooltip?: string;
  isLoading?: boolean;
  search?: string;
}

export type VoteMetadata = {
  vote: string;
  voterId: string;
  voteTxHash: string;
  voteTxIndex: number;
  isOwner: boolean;
};

export type MappedOutSubmitMetadataExtra = {
  drepUpdate: DRepMetadata;
  voteUpdate: VoteMetadata;
};
export type SubmitMetadataType = 'drepUpdate' | 'voteUpdate';
export type SubmitMetadataExtra = {
  [K in SubmitMetadataType]?: MappedOutSubmitMetadataExtra[K];
};

export interface RationaleDataNormal {
  comment: string;
}
export interface RationaleDataJsonLd {
  comment: {
    '@type': string;
    '@value': string;
  };
}

export type RationaleDataVariants = RationaleDataNormal | RationaleDataJsonLd;
