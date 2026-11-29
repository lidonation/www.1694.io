'use client';
import {
  AdaAmount,
  DateValue,
  TimeOfDay,
} from '@/components/formatting/Values';
import MarkdownParser from '@/components/atoms/MarkdownParser';
import { ViewExternalGovAction } from '@/components/atoms/ViewExternalGovAction';
import GovernanceLifecycleBadge from '@/components/atoms/GovernanceLifecycleBadge';
import { useGetProposalMetadataByHashQuery } from '@/hooks/useGetProposalMetadataByHash';
import { useEpochParamsQuery } from '@/hooks/useEpochParamsQuery';
import { getThresholdsForType } from '@/lib/governanceThresholds';
import { Alert, Tooltip } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { DRepGovActionVote } from '../../../../types/drep-votes';
import { useGetVoteRationale } from '@/hooks/useGetVoteRationale';
import {
  CheckCircleOutlined as CheckCircleOutline,
  HighlightOff,
  RemoveCircleOutlined as RemoveCircleOutline,
  KeyboardArrowDown,
  KeyboardArrowUp,
} from '@mui/icons-material';

function extractRationaleText(body: unknown): string {
  if (typeof body === 'string') return body.replace(/\\n/g, '\n');
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    const candidate = b.comment ?? b.text ?? b.rationale ?? b.body ?? b.content;
    if (typeof candidate === 'string') return candidate.replace(/\\n/g, '\n');
    return JSON.stringify(b, null, 2).replace(/\\n/g, '\n');
  }
  return String(body);
}

const VOTE_STYLE: Record<
  string,
  { border: string; badge: string; Icon: typeof CheckCircleOutline }
> = {
  Yes: {
    border: 'border-l-success',
    badge: 'bg-success/20 text-green-700',
    Icon: CheckCircleOutline,
  },
  No: {
    border: 'border-l-extra_red',
    badge: 'bg-red-100 text-red-700',
    Icon: HighlightOff,
  },
  'Did not vote': {
    border: 'border-l-gray-400',
    badge: 'bg-gray-100 text-gray-700',
    Icon: RemoveCircleOutline,
  },
  Abstain: {
    border: 'border-l-complementary-200',
    badge: 'bg-complementary-100 text-complementary-400',
    Icon: RemoveCircleOutline,
  },
};

const URL_ONLY = /^(https?:\/\/\S+|proposal\s+as\s+pdf\s*:)/i;

// ── Vote progress bar ─────────────────────────────────────────────────────────
const VoteBar = ({
  yesCount,
  noCount,
  abstainCount,
  yesStake,
  noStake,
  abstainStake,
  totalActiveDRepStake,
  threshold,
}: {
  yesCount: number;
  noCount: number;
  abstainCount: number;
  yesStake: number;
  noStake: number;
  abstainStake: number;
  totalActiveDRepStake?: number;
  threshold: number | null;
}) => {
  const total = yesCount + noCount + abstainCount;
  if (total === 0) return null;

  const votedTotal = yesStake + noStake + abstainStake;
  const hasStake = votedTotal > 0;
  const hasActive =
    hasStake && totalActiveDRepStake && totalActiveDRepStake > 0;

  // All percentages are of eligible stake (totalActiveDRepStake), so they sum to 100%
  const pct = (n: number) =>
    hasActive ? (n / totalActiveDRepStake!) * 100 : 0;
  const yesPct = hasActive ? pct(yesStake) : (yesCount / (total || 1)) * 100;
  const noPct = hasActive ? pct(noStake) : (noCount / (total || 1)) * 100;
  const abstainPct = hasActive
    ? pct(abstainStake)
    : (abstainCount / (total || 1)) * 100;
  const notVoted = hasActive
    ? Math.max(0, totalActiveDRepStake! - votedTotal)
    : 0;
  const notVotedPct = hasActive ? pct(notVoted) : 0;

  const thresholdMet = threshold !== null && yesPct >= threshold;

  return (
    <div className="space-y-2.5">
      {/* Header: eligible stake */}
      {hasActive && (
        <p className="text-[10px] text-gray-400">
          <span className="font-semibold text-gray-600">
            {<AdaAmount value={totalActiveDRepStake!} />}
          </span>{' '}
          eligible DRep stake
        </p>
      )}

      {/* Progress bar — full width = totalActiveDRepStake */}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-gray-100">
        <div
          className="bg-success absolute top-0 left-0 h-full"
          style={{ width: `${yesPct}%` }}
        />
        <div
          className="bg-extra_red absolute top-0 h-full"
          style={{ left: `${yesPct}%`, width: `${noPct}%` }}
        />
        <div
          className="bg-complementary-200 absolute top-0 h-full"
          style={{ left: `${yesPct + noPct}%`, width: `${abstainPct}%` }}
        />
        {threshold !== null && (
          <Tooltip
            title={`Ratification threshold: ${threshold}%`}
            placement="top"
            arrow
          >
            <div
              className="absolute top-0 h-full w-0.5 cursor-default bg-gray-800/60"
              style={{ left: `${threshold}%` }}
            />
          </Tooltip>
        )}
      </div>

      {/* Vote breakdown — all % of eligible stake, sum to 100% */}
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 text-[11px]">
        <span className="bg-success inline-block h-2 w-2 rounded-full" />
        <span className="text-gray-500">
          Yes{' '}
          <span className="font-semibold text-gray-700">
            {hasStake ? <AdaAmount value={yesStake} /> : yesCount}
          </span>
        </span>
        <span className="text-right font-semibold text-gray-700">
          {yesPct.toFixed(2)}%
        </span>

        <span className="bg-extra_red inline-block h-2 w-2 rounded-full" />
        <span className="text-gray-500">
          No{' '}
          <span className="font-semibold text-gray-700">
            {hasStake ? <AdaAmount value={noStake} /> : noCount}
          </span>
        </span>
        <span className="text-right font-semibold text-gray-700">
          {noPct.toFixed(2)}%
        </span>

        <span className="bg-complementary-200 inline-block h-2 w-2 rounded-full" />
        <span className="text-gray-500">
          Abstain{' '}
          <span className="font-semibold text-gray-700">
            {hasStake ? <AdaAmount value={abstainStake} /> : abstainCount}
          </span>
        </span>
        <span className="text-right font-semibold text-gray-700">
          {abstainPct.toFixed(2)}%
        </span>

        {hasActive && notVoted > 0 && (
          <>
            <span className="inline-block h-2 w-2 rounded-full bg-gray-300" />
            <span className="text-gray-400">
              Not Voted{' '}
              <span className="font-semibold text-gray-500">
                {<AdaAmount value={notVoted} />}
              </span>
            </span>
            <span className="text-right font-semibold text-gray-400">
              {notVotedPct.toFixed(2)}%
            </span>
          </>
        )}
      </div>

      {/* Ratification status */}
      {threshold !== null && (
        <p
          className={`text-[11px] font-medium ${thresholdMet ? 'text-green-600' : 'text-gray-500'}`}
        >
          {thresholdMet
            ? '✓ Threshold met'
            : `${yesPct.toFixed(2)}% Yes · ${threshold}% threshold`}
        </p>
      )}
    </div>
  );
};

// ── Stat chip ─────────────────────────────────────────────────────────────────
const StatChip = ({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) => (
  <span className="flex flex-col items-center rounded-lg bg-gray-50 px-3 py-1.5 text-center">
    <span className="text-[11px] font-bold text-gray-700">{value}</span>
    <span className="text-[9px] font-medium tracking-wider text-gray-400 uppercase">
      {label}
    </span>
  </span>
);

// ── Main card ─────────────────────────────────────────────────────────────────
function renderVoteStatus(action: DRepGovActionVote) {
  if (action.status === 'voting_open')
    return (
      <span className="text-xs">
        Voting open until epoch {action.expiration_epoch}
      </span>
    );
  if (action.status && action.status !== 'unknown')
    return <GovernanceLifecycleBadge status={action.status} />;
  return <span className="text-xs">Status unknown</span>;
}

export const GovActionVoteCard = ({
  action,
}: {
  action: DRepGovActionVote;
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const { proposalMetadata } = useGetProposalMetadataByHashQuery({
    hashQueryString: action?.gov_action_proposal_id,
    isRequired: !Boolean(action?.proposal?.title || action?.proposal?.abstract),
  });

  const { metadata, isMetadataLoading, metadataError } = useGetVoteRationale(
    action?.rationale,
  );
  const { epochParams } = useEpochParamsQuery();

  const title =
    action?.proposal?.title ||
    proposalMetadata?.body?.title ||
    proposalMetadata?.title ||
    '—';

  const rawAbstract =
    action?.proposal?.abstract ||
    proposalMetadata?.body?.abstract ||
    proposalMetadata?.abstract;
  const abstract =
    rawAbstract && !URL_ONLY.test(rawAbstract.trim()) ? rawAbstract : null;

  const rationaleText =
    typeof action?.proposal?.rationale === 'string' &&
    !URL_ONLY.test(action.proposal.rationale.trim())
      ? action.proposal.rationale
      : null;

  const hasExpandableContent =
    abstract || rationaleText || Boolean(action.rationale);

  const thresholds = getThresholdsForType(
    action?.governance_type || action?.type,
    epochParams,
  );

  const voteKey = action?.vote ?? 'Did not vote';
  const vStyle = VOTE_STYLE[voteKey] ?? VOTE_STYLE['Did not vote'];

  const yesCount = action?.drep_yes_count ?? 0;
  const noCount = action?.drep_no_count ?? 0;
  const abstainCount = action?.drep_abstain_count ?? 0;
  const hasVoteCounts = yesCount + noCount + abstainCount > 0;
  const yesStake = action?.drep_yes_stake ?? 0;
  const noStake = action?.drep_no_stake ?? 0;
  const abstainStake = action?.drep_abstain_stake ?? 0;
  const totalActiveDRepStake = action?.drep_total_active_stake ?? 0;
  const ccYes = action?.cc_yes_count ?? 0;
  const ccNo = action?.cc_no_count ?? 0;
  const ccAbstain = action?.cc_abstain_count ?? 0;
  const ccTotal = ccYes + ccNo + ccAbstain;

  // Derive start epoch from expiration and gov_action_lifetime
  const startEpoch =
    action?.expiration_epoch != null && epochParams?.gov_action_lifetime != null
      ? action.expiration_epoch - epochParams.gov_action_lifetime
      : null;

  let voteDate: ReactNode = 'Date unknown';
  if (action.vote === 'Did not vote') voteDate = 'No vote date';
  else if (action.time_voted)
    voteDate = (
      <>
        <DateValue value={action.time_voted} epoch={action.epoch_no} /> ·{' '}
        <TimeOfDay value={action.time_voted} />
      </>
    );

  return (
    <div
      className={`rounded-xl border border-l-4 border-gray-100 bg-white shadow-sm ${vStyle.border} transition-shadow hover:shadow-md`}
    >
      {/* ── Stats section (always visible) ──────────────────────────── */}
      <div className="flex flex-col gap-3 p-4">
        {/* Row 1: vote badge · type chip · lifecycle · date + links */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${vStyle.badge}`}
            >
              <vStyle.Icon sx={{ fontSize: 14 }} />
              <span>{voteKey}</span>
            </div>
            <span className="bg-extra_gray rounded-full px-2 py-0.5 text-[10px] font-medium text-gray-600">
              {action?.governance_type || action?.type || 'Type unknown'}
            </span>
            {renderVoteStatus(action)}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-gray-400">{voteDate}</span>
            <ViewExternalGovAction
              actionId={action?.gov_action_proposal_id}
              txHash={action.proposal_tx_hash}
              txIndex={Number(action?.gov_action_proposal_index) || 0}
              minimal
            />
          </div>
        </div>

        {/* Row 2: title */}
        <h3 className="text-titles text-sm leading-snug font-semibold">
          {title}
        </h3>

        {/* Row 3: epoch stats chips */}
        <div className="flex flex-wrap items-center gap-2">
          {startEpoch !== null && (
            <StatChip label="Voting Start" value={`Epoch ${startEpoch}`} />
          )}
          {action?.expiration_epoch != null && (
            <StatChip
              label="Voting Deadline"
              value={`Epoch ${action.expiration_epoch}`}
            />
          )}
          {epochParams?.gov_action_lifetime != null && (
            <StatChip
              label="Active"
              value={`${epochParams.gov_action_lifetime} epochs`}
            />
          )}
          {thresholds.dvt !== null && !thresholds.isInfoAction && (
            <StatChip
              label={thresholds.dvtLabel ?? 'DRep Threshold'}
              value={`≥${thresholds.dvt}%`}
            />
          )}
          {thresholds.pvt !== null && (
            <StatChip label="SPO Threshold" value={`≥${thresholds.pvt}%`} />
          )}
          {thresholds.isInfoAction && (
            <span className="text-[10px] text-gray-400 italic">
              No ratification threshold
            </span>
          )}
        </div>

        {/* Row 4: DRep vote breakdown + progress bar */}
        {hasVoteCounts && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold tracking-wider text-gray-400 uppercase">
              DRep Votes
            </p>
            <VoteBar
              yesCount={yesCount}
              noCount={noCount}
              abstainCount={abstainCount}
              yesStake={yesStake}
              noStake={noStake}
              abstainStake={abstainStake}
              totalActiveDRepStake={totalActiveDRepStake}
              threshold={thresholds.isInfoAction ? null : thresholds.dvt}
            />
          </div>
        )}

        {/* Row 5: CC vote summary */}
        {ccTotal > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <span className="text-[10px] font-bold tracking-wider text-gray-400 uppercase">
              CC
            </span>
            <span className="flex items-center gap-1">
              <span className="bg-success inline-block h-2 w-2 rounded-full" />
              <span className="font-semibold text-gray-700">{ccYes}</span>
              <span className="text-gray-400">Yes</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="bg-extra_red inline-block h-2 w-2 rounded-full" />
              <span className="font-semibold text-gray-700">{ccNo}</span>
              <span className="text-gray-400">No</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="bg-complementary-200 inline-block h-2 w-2 rounded-full" />
              <span className="font-semibold text-gray-700">{ccAbstain}</span>
              <span className="text-gray-400">Abstain</span>
            </span>
            {!thresholds.isInfoAction && ccTotal > 0 && (
              <span className="text-gray-500">
                · {((ccYes / ccTotal) * 100).toFixed(0)}% yes
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Expandable content ───────────────────────────────────────── */}
      {hasExpandableContent && (
        <>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex w-full items-center justify-between border-t border-gray-100 px-4 py-2 text-[11px] font-semibold tracking-wider text-gray-400 uppercase hover:bg-gray-50 hover:text-gray-600"
          >
            <span>Details &amp; Rationale</span>
            {isExpanded ? (
              <KeyboardArrowUp sx={{ fontSize: 16 }} />
            ) : (
              <KeyboardArrowDown sx={{ fontSize: 16 }} />
            )}
          </button>

          {isExpanded && (
            <div className="flex flex-col gap-3 border-t border-gray-100 px-4 pt-3 pb-4">
              {abstract && (
                <div>
                  <p className="mb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">
                    Abstract
                  </p>
                  <div className="text-xs leading-relaxed text-gray-600">
                    <MarkdownParser text={abstract} />
                  </div>
                </div>
              )}
              {rationaleText && (
                <div>
                  <p className="mb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">
                    Rationale
                  </p>
                  <div className="text-xs leading-relaxed whitespace-pre-wrap text-gray-600">
                    <MarkdownParser text={rationaleText} />
                  </div>
                </div>
              )}
              {!isMetadataLoading && !metadataError && metadata?.body && (
                <div>
                  <p className="mb-1 text-[10px] font-bold tracking-wider text-gray-400 uppercase">
                    Vote Rationale
                  </p>
                  <div className="text-xs leading-relaxed whitespace-pre-wrap text-gray-600">
                    {extractRationaleText(metadata.body)}
                  </div>
                </div>
              )}
              {metadataError && (
                <Alert severity="error" sx={{ fontSize: 12 }}>
                  Failed to load vote rationale.
                </Alert>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
