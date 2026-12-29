import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import {
  constitutionGuardrailsId,
  shortIdentifier,
} from '@/lib/constitutionReader';
import type {
  ConstitutionHistory,
  ConstitutionVersion,
  ConstitutionRowStatus,
} from '@/lib/constitutionHistory';
import type { ConstitutionTextResult } from '@/services/requests/getConstitutionText';
import { CopyHash, GovernanceActionLink } from './VersionActions';
import { useConstitutionDates } from './useConstitutionDates';
import { versionBadge } from './versionStatus';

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
  const { long: formatDate, epoch: date } = useConstitutionDates(network);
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
  const badge = versionBadge(version, status);
  const noAction = version.id === 'interim' ? t('fNoAction') : '—';
  const host =
    result?.textSource ?? (original ? new URL(original).hostname : null);
  return (
    <aside
      className="cip-source constitution-card rounded-medium border-border-subtle bg-surface-raised gap-space-4 p-space-5 flex flex-col border wrap-anywhere"
      aria-labelledby="constitution-version-title"
    >
      <h2 id="constitution-version-title" className="type-label">
        {t(current ? 'factsTitle' : 'factsTitleOld')}
      </h2>
      <dl className="type-body-small">
        <dt>{t('fVersion')}</dt>
        <dd className="gap-space-2 flex flex-wrap items-center">
          <span lang="en">{version.name}</span>
          <Badge kind={badge.kind}>{t(badge.key)}</Badge>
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
              <code lang="en" className="type-mono-small">
                {version.anchor.hash}
              </code>
              <CopyHash
                key={version.anchor.hash}
                hash={version.anchor.hash}
                label={t('copyHash')}
                failedLabel={t('copyFailed')}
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
              <code lang="en" title={version.guardrailsScriptHash}>
                {shortIdentifier(version.guardrailsScriptHash)}
              </code>
            </Link>
          ) : (
            '—'
          )}
        </dd>
        <dt>{t('fText')}</dt>
        <dd className="gap-space-1 flex flex-col items-start">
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
