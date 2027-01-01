import { useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { Badge } from '@/components/ui/Badge';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { headerDestinations } from '@/components/layout/header.types';
import { earlyTreasuryPath } from '@/lib/analyticsAddress';
import type { ActivityBeforeGovernance } from '../../../../backend/src/activity/activity.types';

type Transfer = Extract<ActivityBeforeGovernance, { event: 'transfer' }>;

function CertificatesEnded({ headingId }: { headingId?: string }) {
  const t = useTranslations('pulse');
  return (
    <>
      <h4 id={headingId} className="type-label">
        {t('certificatesEnded')}
      </h4>
      <p>{t('certificatesEndedBody')}</p>
      <span className="inline-flex min-h-11 items-center">
        <Link href={earlyTreasuryPath}>{t('certificatesEndedLink')}</Link>
      </span>
    </>
  );
}

function TransferDetails({
  transfer: { id, epoch, lovelace, purpose, transactions },
  headingId,
}: {
  transfer: Transfer;
  headingId?: string;
}) {
  const t = useTranslations('pulse');
  const timeline = useTranslations('timeline');
  const title = purpose ?? t('beforeGovernanceTransfer', { epoch });
  return (
    <>
      <div className="gap-space-2 flex flex-wrap">
        <Badge kind="neutral">{t('beforeGovernance')}</Badge>
        {purpose === null && (
          <Badge kind="neutral" outlined mark="ring">
            {t('beforeGovernanceUnconfirmed')}
          </Badge>
        )}
      </div>
      {/* Purposes are stored in English only. */}
      <h4
        id={headingId}
        lang={purpose === null ? undefined : 'en'}
        className="type-label wrap-anywhere"
      >
        {title}
      </h4>
      <p>
        <Money lovelace={lovelace} />
      </p>
      <p>{t('beforeGovernanceApproved')}</p>
      <div className="gap-x-space-4 flex flex-wrap">
        <span className="inline-flex min-h-11 items-center">
          <Link
            href={`${headerDestinations.offChain}/${id}`}
            aria-label={t('beforeGovernanceViewName', { title })}
          >
            {t('beforeGovernanceView')}
          </Link>
        </span>
        {transactions.map((hash) => (
          <span key={hash} className="inline-flex min-h-11 items-center">
            <ExplorerLink
              kind="transaction"
              id={hash}
              label={timeline('transactionName', { event: title })}
            >
              {timeline('transaction')}
            </ExplorerLink>
          </span>
        ))}
      </div>
    </>
  );
}

/** A large treasury transfer from before governance, or the end of the certificates that made them. */
export function BeforeGovernanceEntry({
  item,
  headingId,
}: {
  item: ActivityBeforeGovernance;
  headingId?: string;
}) {
  return (
    <div className="gap-space-2 type-body-small flex min-w-0 flex-col">
      {item.event === 'transfer' ? (
        <TransferDetails transfer={item} headingId={headingId} />
      ) : (
        <CertificatesEnded headingId={headingId} />
      )}
    </div>
  );
}
