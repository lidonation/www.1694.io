import { useFormatter } from 'next-intl';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import {
  constitutionEpochDate,
  constitutionGuardrailsId,
  shortIdentifier,
} from '@/lib/constitutionReader';
import type {
  ConstitutionHistory,
  ConstitutionVersion,
  ConstitutionRowStatus,
} from '@/lib/constitutionHistory';
import type { ConstitutionTextResult } from '@/services/requests/getConstitutionText';
import { CopyDocumentHash, GovernanceActionLink } from './VersionActions';

const badgeKinds = {
  in_force: 'success',
  replaced: 'neutral',
  not_ratified: 'danger',
  proposed: 'neutral',
  unconfirmed: 'neutral',
} as const;

const statusKeys = {
  in_force: 'stInForce',
  replaced: 'stReplaced',
  not_ratified: 'stNotRatified',
  proposed: 'stProposed',
  unconfirmed: 'stUnconfirmed',
} as const;

/** When the version was in force, or when it was proposed and expired. */
function LifecycleFacts({
  version,
  network,
  status,
}: {
  version: ConstitutionVersion;
  network: ConstitutionHistory['network'];
  status: ConstitutionRowStatus;
}) {
  const t = useConstitutionReaderTranslations();
  const format = useFormatter();
  const formatDate = (date: Date) =>
    format.dateTime(date, { dateStyle: 'long', timeZone: 'UTC' });
  const date = (epoch: number) =>
    formatDate(constitutionEpochDate(network, epoch));
  const start = version.enteredForceEpoch;
  const end = version.leftForceEpoch;
  if (start !== null) {
    const enteredKey = status === 'in_force' ? 'fEnactedVal' : 'fEnteredVal';
    return (
      <>
        <dt>{t(status === 'unconfirmed' ? 'fEntered' : 'fEnacted')}</dt>
        <dd>
          {end === null
            ? t(enteredKey, { e: start, d: date(start) })
            : t('fFromTo', {
                a: start,
                b: end,
                d1: date(start),
                d2: date(end),
              })}
        </dd>
      </>
    );
  }
  const submitted = version.submittedEpoch;
  if (submitted === null) return null;
  const submittedAt = version.submittedAt
    ? new Date(version.submittedAt)
    : null;
  const expiry = version.expiryEpoch;
  return (
    <>
      <dt>{t('fProposed')}</dt>
      <dd>
        {submittedAt && Number.isFinite(submittedAt.getTime())
          ? t('fProposedVal', { e: submitted, d: formatDate(submittedAt) })
          : t('epochShort', { e: submitted })}
      </dd>
      {expiry !== null && status === 'not_ratified' ? (
        <>
          <dt>{t('fExpired')}</dt>
          <dd>{t('fExpiredVal', { e: expiry })}</dd>
        </>
      ) : null}
    </>
  );
}

export function VersionCard({
  version,
  network,
  status,
  result,
  original,
  compare,
}: {
  version: ConstitutionVersion;
  network: ConstitutionHistory['network'];
  status: ConstitutionRowStatus;
  result?: ConstitutionTextResult;
  original?: string;
  compare?: string;
}) {
  const t = useConstitutionReaderTranslations();
  const current = status === 'in_force';
  const noAction = version.id === 'interim' ? t('fNoAction') : '—';
  const host =
    result?.textSource ?? (original ? new URL(original).hostname : null);
  return (
    <aside
      className="cip-source constitution-card rounded-medium border-border-subtle bg-surface-raised flex flex-col gap-4 border p-5 wrap-anywhere"
      aria-labelledby="constitution-version-title"
    >
      <h2 id="constitution-version-title" className="type-label">
        {t(current ? 'factsTitle' : 'factsTitleOld')}
      </h2>
      <dl className="type-body-small">
        <dt>{t('fVersion')}</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <span lang="en">{version.name}</span>
          <Badge kind={badgeKinds[status]}>
            {t(
              version.id === 'interim' && status === 'replaced'
                ? 'stInterim'
                : statusKeys[status],
            )}
          </Badge>
        </dd>
        <LifecycleFacts version={version} network={network} status={status} />
        <dt>{t('fAction')}</dt>
        <dd>
          {version.actionId ? (
            <GovernanceActionLink id={version.actionId} />
          ) : (
            noAction
          )}
        </dd>
        <dt>{t('fHash')}</dt>
        <dd>
          {version.anchor ? (
            <>
              <code className="type-mono-small">{version.anchor.hash}</code>
              <CopyDocumentHash
                key={version.anchor.hash}
                hash={version.anchor.hash}
              />
            </>
          ) : (
            '—'
          )}
        </dd>
        <dt>{t('fScript')}</dt>
        <dd>
          {version.guardrailsScriptHash ? (
            <Link href={`#${constitutionGuardrailsId}`}>
              <code title={version.guardrailsScriptHash}>
                {shortIdentifier(version.guardrailsScriptHash)}
              </code>
            </Link>
          ) : (
            '—'
          )}
        </dd>
        <dt>{t('fText')}</dt>
        <dd className="flex flex-col items-start gap-1">
          <span>
            {host && result?.text
              ? t(result.textCheck === 'match' ? 'fTextVal' : 'fTextMismatch', {
                  a: host,
                })
              : t('textNotFetched')}
          </span>
          {original ? (
            <Link href={original} external>
              {t('readOriginal')}
            </Link>
          ) : null}
        </dd>
      </dl>
      {compare ? <Link href={compare}>{t('compareWithPrev')}</Link> : null}
    </aside>
  );
}
