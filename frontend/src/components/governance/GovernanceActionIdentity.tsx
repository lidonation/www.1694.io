'use client';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from '@/navigation';
import { useTransition } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import {
  ActionCard,
  ActionCopyValue,
  useActionCardTranslations,
} from './ActionCard';
import { actionTypeKeys } from './actionPresentation';
export function ActionIdentity({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useActionCardTranslations();
  const ref = useTranslations('governanceReference');
  const locale = useLocale();
  const { anchor, identity } = record;
  const anchorBadge = {
    match: 'success',
    mismatch: 'danger',
    unreachable: 'warning',
    unchecked: 'warning',
  } as const;
  const row = (
    key:
      | 'actionId'
      | 'cip129'
      | 'type'
      | 'anchorUrl'
      | 'anchorHash'
      | 'deposit'
      | 'returnAddress',
    value: string | null,
    copy = value,
  ) => (
    <div className="gap-space-2 flex min-w-0 flex-col" key={key}>
      <dt className="type-caption-strong">{t(key)}</dt>
      <dd className="gap-space-2 m-0 flex min-w-0 flex-col">
        {value === null ? (
          <span className="type-body-small text-text-secondary">
            {t('unknown')}
          </span>
        ) : (
          <ActionCopyValue
            value={copy ?? value}
            displayValue={value}
            label={t(key)}
          />
        )}
        {key === 'anchorHash' && (
          <div>
            <Badge kind={anchorBadge[anchor.state ?? 'unchecked']}>
              {t(anchor.state ?? 'unchecked')}
            </Badge>
          </div>
        )}
        {key === 'deposit' && (
          <>
            <span className="type-body-small">
              {t(
                identity.depositState === 'unknown'
                  ? 'depositUnknown'
                  : identity.depositState,
              )}
            </span>
            <p className="type-caption text-text-secondary">
              {t('depositCaveat')}
            </p>
          </>
        )}
      </dd>
    </div>
  );
  return (
    <ActionCard title={t('identity')}>
      <dl className="gap-space-5 flex min-w-0 flex-col">
        {row('actionId', `${identity.txHash}#${identity.certIndex}`)}
        {row('cip129', record.id)}
        {row(
          'type',
          record.type ? ref(`type.${actionTypeKeys[record.type]}`) : null,
        )}
        {row('anchorUrl', anchor.url)}
        {row('anchorHash', anchor.hash)}
        {row(
          'deposit',
          identity.depositLovelace === null
            ? null
            : adaValue(
                lovelaceAdaValue(identity.depositLovelace),
                locale,
                'full',
                'signing',
              ),
          identity.depositLovelace,
        )}
        {row('returnAddress', identity.depositReturnAddress)}
        <div className="gap-space-2 flex min-w-0 flex-col">
          <dt className="type-caption-strong">{t('entity')}</dt>
          <dd className="type-body-small m-0">{t('unclaimed')}</dd>
        </div>
      </dl>
      <ExplorerLink
        kind="transaction"
        id={identity.txHash}
        label={t('transaction')}
      />
    </ActionCard>
  );
}
export function ActionAbstract({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useActionCardTranslations();

  const { anchor } = record;
  const link = actionAnchorLink(anchor.url);
  const unreachable = anchor.state === 'unreachable';
  return (
    <ActionCard title={t(unreachable ? 'unloaded' : 'asks')}>
      {unreachable ? (
        <>
          <p className="type-body-small text-text-secondary">
            {t('unloadedExplanation')}
          </p>
          <div className="gap-space-3 flex flex-wrap items-center">
            <RetryAnchor />
            {link && (
              <Link href={link.href} external>
                {t(link.ipfs ? 'fullText' : 'openAnchor')}
              </Link>
            )}
          </div>
        </>
      ) : (
        <>
          {anchor.state === 'mismatch' && (
            <Alert kind="danger" title={t('mismatchTitle')}>
              {t('mismatchExplanation')}
            </Alert>
          )}
          {anchor.state === null && (
            <p className="type-body-small text-text-secondary">
              {t('unverified')}
            </p>
          )}
          <h3 className="type-title-sm">{t('abstract')}</h3>
          {anchor.abstract ? (
            <div className="type-body w-full min-w-0" lang="und" translate="no">
              <UserMarkdown source={anchor.abstract} />
            </div>
          ) : (
            <p className="type-body-small text-text-secondary">
              {t('noAbstract')}
            </p>
          )}
          {(['motivation', 'rationale'] as const).map((field) =>
            anchor[field] ? (
              <div key={field} className="gap-space-3 flex min-w-0 flex-col">
                <h3 className="type-title-sm">{t(field)}</h3>
                <div
                  className="type-body w-full min-w-0"
                  lang="und"
                  translate="no"
                >
                  <UserMarkdown source={anchor[field]} />
                </div>
              </div>
            ) : null,
          )}
          <p className="type-caption text-text-secondary">{t('asPublished')}</p>
          {link && (
            <Link href={link.href} external>
              {t(link.ipfs ? 'fullText' : 'openAnchor')}
            </Link>
          )}
        </>
      )}
    </ActionCard>
  );
}

function RetryAnchor() {
  const t = useActionCardTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {t('retry')}
    </Button>
  );
}
