'use client';
import { AdaAmount } from '@/components/formatting/Values';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import type { DelegationConfirmationProps } from '../../../types/transactionReview';
import type { Protocol } from '@/models/wallet';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import getEpochParams from '@/services/requests/getEpochParams';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { dRepPhraseProcessor } from '@/lib/utils';
import { getDrepMatches } from '@/services/requests/drepMatch';
import { useMatchScoreText } from '@/components/votingCenter/DrepMatchPanel';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { Button } from '../ui/Button';
import { Alert } from '../ui/Alert';
import { TransactionReviewDialog } from './TransactionReviewDialog';

function readableName(
  drep: { metadata?: unknown } | undefined,
  fallback: string,
) {
  const metadata = drep?.metadata as
    | {
        json_metadata?: { body?: { givenName?: unknown } };
      }
    | undefined;
  const value = metadata?.json_metadata?.body?.givenName;
  if (typeof value === 'string' && value) return value;
  if (
    value &&
    typeof value === 'object' &&
    '@value' in value &&
    typeof value['@value'] === 'string'
  )
    return value['@value'];
  return fallback;
}

export function DelegationConfirmation(props: DelegationConfirmationProps) {
  const t = useTranslations('delegationReview');
  const matchText = useTranslations('votingCenter.match');
  const score = useMatchScoreText();
  const [retiredAccepted, setRetiredAccepted] = useState(false);
  const continued = useRef(false);
  const {
    currentDelegation,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
  } = useGetAdaHolderCurrentDelegationQuery(props.stakeKey);
  const {
    dRep: target,
    isDRepLoading: isTargetLoading,
    isDRepFetching: isTargetFetching,
    fetchError: targetError,
  } = useGetSingleDRepQuery(props.targetId);
  const match = props.match;
  const targetPending = isTargetLoading || (match && isTargetFetching);
  const targetUnavailable = Boolean(
    match && !targetPending && (targetError || !target),
  );
  const warnRetired =
    !retiredAccepted && (props.isRetired || Boolean(target?.retired));
  const currentId = currentDelegation?.drep_view;
  const { dRep: current } = useGetSingleDRepQuery(currentId ?? undefined);
  const currentKey = currentId ? dRepPhraseProcessor(currentId) : undefined;
  const currentChanged =
    !!match &&
    !isCurrentDelegationLoading &&
    currentDelegation !== undefined &&
    currentKey !== dRepPhraseProcessor(match.currentId);
  const currentMatch = useQuery({
    queryKey: [
      'voting-center',
      match?.stakeAddress,
      'current-drep-match',
      currentKey,
    ],
    enabled: Boolean(
      match && currentKey && !currentChanged && !match.currentScore,
    ),
    queryFn: ({ signal }) =>
      getDrepMatches(match!.stakeAddress, signal, currentKey),
    retry: false,
    gcTime: 0,
  });
  const currentScore =
    match?.currentScore ??
    currentMatch.data?.find(
      (row) => dRepPhraseProcessor(row.view) === currentKey,
    )?.match;
  const protocol = useQuery<Protocol>({
    queryKey: [QUERY_KEYS.getEpochParamsKey, 'delegation-review'],
    queryFn: getEpochParams,
    staleTime: 0,
  });
  const name = readableName(target, props.targetId);
  const currentName = currentId
    ? readableName(current, currentId)
    : t('nobody');
  // Wait for the target too, so a retired DRep always gets its warning.
  const ready =
    !targetPending &&
    !targetUnavailable &&
    !currentChanged &&
    !isCurrentDelegationLoading &&
    !isCurrentDelegationError &&
    currentDelegation !== undefined &&
    protocol.isSuccess &&
    /^\d+$/.test(String(protocol.data.key_deposit)) &&
    Number.isSafeInteger(Number(protocol.data.key_deposit));
  let currentDisplay = currentName;
  if (isCurrentDelegationLoading || isTargetLoading)
    currentDisplay = t('loading');
  if (isCurrentDelegationError) currentDisplay = t('unavailable');
  const summary = (
    <>
      {!match && (
        <p>{t(currentId ? 'replacing' : 'changes', { name: currentName })}</p>
      )}
      <dl className="grid min-w-0 gap-2">
        <dt className="type-caption text-text-secondary">{t('drepId')}</dt>
        <dd className="font-mono wrap-anywhere">{props.targetId}</dd>
        <dt className="type-caption text-text-secondary">
          {match ? matchText('now') : t('current')}
        </dt>
        <dd className="wrap-anywhere">
          {currentDisplay}
          {match &&
            !currentChanged &&
            (currentScore ? (
              <p>{score(currentScore)}</p>
            ) : (
              <p>
                {matchText(
                  currentMatch.isFetching ? 'loading' : 'scoreUnavailable',
                )}
              </p>
            ))}
          {currentId && currentName !== currentId && (
            <span className="mt-1 block font-mono">{currentId}</span>
          )}
        </dd>
        {match && (
          <>
            <dt className="type-caption text-text-secondary">
              {matchText('newDrep')}
            </dt>
            <dd className="wrap-anywhere">
              {name}
              <p>{score(match.targetScore)}</p>
            </dd>
          </>
        )}
      </dl>
      {match && (
        <div className="grid gap-2">
          <p className="type-title-s">{matchText('changes')}</p>
          <ul className="list-disc space-y-1 ps-5">
            <li>{matchText('power')}</li>
            <li>{matchText('answers')}</li>
            <li>{matchText('notes')}</li>
            <li>{matchText('record')}</li>
          </ul>
          <p className="type-title-s">{matchText('transaction')}</p>
          <p>{matchText('certificate')}</p>
          {!props.registrationRequired && <p>{matchText('noDeposit')}</p>}
          <p>{matchText('rule')}</p>
        </div>
      )}
      {props.registrationRequired && ready && (
        <Alert
          kind="info"
          title={t.rich('deposit', {
            amount: () => (
              <AdaAmount
                value={lovelaceAdaValue(String(protocol.data.key_deposit))}
                context="signing"
              />
            ),
          })}
        >
          {t('registration')}
        </Alert>
      )}
      {!ready && (
        <Alert
          kind={
            isCurrentDelegationError ||
            protocol.isError ||
            targetUnavailable ||
            currentChanged
              ? 'danger'
              : 'info'
          }
          title={t(
            isCurrentDelegationError ||
              protocol.isError ||
              targetUnavailable ||
              currentChanged
              ? 'unavailable'
              : 'loading',
          )}
        >
          {currentChanged
            ? matchText('delegationChanged')
            : t('waitForDetails')}
        </Alert>
      )}
      {props.ownDrepRetirement && (
        <Alert kind="warning" title={t('ownRetirementTitle')}>
          {t.rich('ownRetirementBody', {
            id: props.ownDrepRetirement.id,
            amount: () => (
              <AdaAmount
                value={lovelaceAdaValue(props.ownDrepRetirement!.deposit)}
                context="signing"
              />
            ),
          })}
        </Alert>
      )}
      <p className="text-text-secondary">{t('fee')}</p>
    </>
  );
  return (
    <TransactionReviewDialog
      title={warnRetired ? t('retiredTitle') : t('title', { name })}
      summary={warnRetired ? undefined : summary}
      onClose={props.onCancel}
      actions={
        warnRetired ? (
          <>
            <Button onClick={props.onCancel}>{t('chooseAnother')}</Button>
            <Button
              variant="secondary"
              onClick={() => setRetiredAccepted(true)}
            >
              {t('anyway')}
            </Button>
          </>
        ) : (
          <>
            <Button
              disabled={!ready}
              onClick={() => {
                if (continued.current || !ready) return;
                continued.current = true;
                props.onContinue({
                  expectedStakeAddress: props.stakeAddress,
                  protocolParams: protocol.data,
                  summary,
                  autoSign: props.autoSign,
                  delegation: {
                    targetName: name,
                    currentName: currentId ? currentName : null,
                  },
                });
              }}
            >
              {t('continue')}
            </Button>
            <Button variant="secondary" onClick={props.onCancel}>
              {t('cancel')}
            </Button>
          </>
        )
      }
    >
      {warnRetired && (
        <Alert kind="warning" title={t('retiredWarning')}>
          {t('retiredBody', { name })}
        </Alert>
      )}
    </TransactionReviewDialog>
  );
}
