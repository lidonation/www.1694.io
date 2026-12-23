'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { Table, type TableColumn } from '@/components/ui/Table';
import { cx, focusRing } from '@/components/ui/classes';
import { useAdaFormatter } from '@/components/formatting/Values';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { drepLinkPath } from '@/lib/profileTabs';
import type { VoterBody } from '@/lib/actionVoters';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import { ActionId } from './ActionId';
import { VoteBadge } from './VoteBadge';

const published = { lang: 'und', translate: 'no' } as const;

function voterName(body: VoterBody, row: GovernanceActionVote) {
  const name = row.name?.trim() || null;
  if (body !== 'pools' || !row.ticker) return name;
  return name ? `${name} (${row.ticker})` : row.ticker;
}

/**
 * Name and ID of one voter. Only a DRep has a page on 1694.io, and only when
 * its ID is a DRep ID: an off-chain alias that is not one stays plain text.
 */
export function Voter({
  body,
  row,
  scriptLabel,
}: {
  body: VoterBody;
  row: GovernanceActionVote;
  scriptLabel?: string;
}) {
  const t = useTranslations('governanceActionVoters');
  const ui = useTranslations('ui');
  const name = voterName(body, row);
  const shortId = shortenDRepId(row.voterId);
  const drep = body === 'dreps' && /^drep(?:_script)?1/.test(row.voterId);
  // Only a DRep row takes a handle; pool and committee fallbacks stay as they are.
  const { ref, result } = useVisibleAdaHandle(drep ? row.voterId : null);
  const handle = drep ? parseDisplayHandle(result?.handle) : null;
  let label: ReactNode = null;
  if (body === 'dreps' && !drep)
    label = (
      <span className="type-body-strong wrap-anywhere" {...published}>
        {name ?? row.voterId}
      </span>
    );
  else if (name && drep)
    label = (
      // An empty handle slot would take width from the name and wrap it.
      <span className="gap-space-2 flex min-h-[26px] min-w-0 items-center">
        <Link
          href={drepLinkPath(row.voterId)}
          prefetch={false}
          className={cx(
            'type-body-strong text-action-primary rounded-small ui-hover:text-action-primary-hover wrap-anywhere underline decoration-1 underline-offset-4',
            focusRing,
          )}
        >
          <span {...published}>{name}</span>
        </Link>
        {handle && <StableHandleSlot handle={handle} size="label" compact />}
      </span>
    );
  else if (drep)
    // Unnamed DRep: the chip takes the place of "No name provided" in the
    // same reserved box; without a usable handle the fallback stays.
    label = (
      <span className="grid min-w-0 items-center">
        <span
          aria-hidden={handle ? true : undefined}
          className={cx(
            'type-body text-text-secondary col-start-1 row-start-1',
            handle && 'invisible',
          )}
        >
          {ui('noNameProvided')}
        </span>
        <StableHandleSlot
          handle={handle}
          size="label"
          className="col-start-1 row-start-1"
        />
      </span>
    );
  else if (name)
    label = (
      <span className="type-body-strong wrap-anywhere" {...published}>
        {name}
      </span>
    );
  else if (body !== 'committee')
    label = (
      <span className="type-body text-text-secondary">{t('unnamedPool')}</span>
    );
  return (
    <div
      ref={ref}
      className="gap-space-1 flex min-w-0 flex-col"
      data-voter={body}
    >
      {label}
      <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
        {(drep || body !== 'dreps') && (
          <ActionId
            id={row.voterId}
            displayId={shortId}
            copyLabel={t('copyId', { voter: name ?? shortId })}
            copiedMessage={t('idCopied')}
          />
        )}
        {drep && row.isScript === true && scriptLabel && (
          <span className="type-caption text-text-secondary">
            {scriptLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function Unknown({ label }: { label: string }) {
  return (
    <span role="img" aria-label={label}>
      —
    </span>
  );
}

/**
 * The columns of a voter row, shared by the Who voted card and the votes page.
 * Off-chain votes have no epoch, so they drop the Voted column.
 */
export function useVoterColumns(
  body: VoterBody,
  scriptLabel?: string,
  { voted = true }: { voted?: boolean } = {},
): TableColumn<GovernanceActionVote>[] {
  const t = useTranslations('governanceActionVoters');
  const formatAda = useAdaFormatter();
  const committee = body === 'committee';
  const columns: TableColumn<GovernanceActionVote>[] = [
    {
      key: 'voter',
      header: t(committee ? 'columns.member' : 'columns.voter'),
      width: committee ? '60%' : '46%',
      cell: (row) => <Voter body={body} row={row} scriptLabel={scriptLabel} />,
    },
    {
      key: 'vote',
      header: t('columns.vote'),
      width: committee ? '22%' : '18%',
      cell: (row) => <VoteBadge vote={row.vote} />,
    },
  ];
  if (!committee)
    columns.push({
      key: 'power',
      header: t('columns.power'),
      width: '20%',
      align: 'end',
      mono: true,
      cell: (row) => {
        const ada = lovelaceAdaValue(row.votingPowerLovelace);
        return ada === null ? (
          <Unknown label={t('powerUnknown')} />
        ) : (
          formatAda(ada, 'list')
        );
      },
    });
  if (voted)
    columns.push({
      key: 'voted',
      header: t('columns.voted'),
      width: committee ? '18%' : '16%',
      cell: (row) =>
        row.epoch === null ? (
          <Unknown label={t('epochUnknown')} />
        ) : (
          t('epoch', { epoch: row.epoch })
        ),
    });
  return columns;
}

export function ActionVoterTable({
  body,
  rows,
  voted,
}: {
  body: VoterBody;
  rows: GovernanceActionVote[];
  /** False for off-chain votes, which have no epoch. */
  voted?: boolean;
}) {
  const t = useTranslations('governanceActionVoters');
  const [voter, ...facts] = useVoterColumns(body, undefined, { voted });
  return (
    <Table
      caption={t('caption', { body })}
      columns={[voter, ...facts]}
      rows={rows}
      getRowKey={(row) => row.voterId}
      density="compact"
      renderCard={(row) => (
        <div className="gap-space-3 flex min-w-0 flex-col">
          {voter.cell(row)}
          <dl className="gap-x-space-6 gap-y-space-3 flex flex-wrap">
            {facts.map((column) => (
              <div
                key={column.key}
                className="gap-space-1 flex min-w-0 flex-col"
              >
                <dt className="type-caption-strong text-text-secondary">
                  {column.header}
                </dt>
                <dd
                  className={cx('type-body-small', column.mono && 'font-mono')}
                >
                  {column.cell(row)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    />
  );
}
