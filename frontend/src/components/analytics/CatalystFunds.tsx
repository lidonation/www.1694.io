'use client';

import { useTranslations } from 'next-intl';
import { useCatalystTransfers } from '@/components/catalyst/useCatalystTransfers';
import { Button } from '@/components/ui/Button';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { catalystFundName } from '@/lib/catalystProposals';
import { entityPath } from '@/lib/entityRoutes';
import { recordHandoff } from '@/lib/external/recordHandoff';
import type { CatalystTransfers, EarlyPayment } from './earlyTreasury.types';

const FUND_HOST = 'projectcatalyst.io';

function FundedEntities({
  fund,
  entities,
}: CatalystTransfers['funds'][number]) {
  const t = useTranslations('earlyTreasury.catalyst');
  const title = t('entitiesOf', { fund: `${fund}` });
  const count = t('entities', { count: entities.length });
  return (
    <Modal
      title={title}
      trigger={
        <Button variant="secondary" aria-label={`${count}. ${title}`}>
          {count}
        </Button>
      }
    >
      <div className="space-y-space-4">
        <p className="type-body-small text-text-secondary">
          {t('entitiesNote')}
        </p>
        <ul className="space-y-space-2">
          {entities.map(({ slug, name }) => (
            <li key={slug} translate="no">
              <Link href={entityPath(slug)}>{name}</Link>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/** The funds of a confirmed Catalyst transfer. Rounds have none: they paid voters, not projects. */
export function CatalystFunds({
  entry,
}: {
  entry: Pick<EarlyPayment, 'kind' | 'catalystFunds'>;
}) {
  const t = useTranslations('earlyTreasury.catalyst');
  const funds = entry.kind === 'transfer' ? entry.catalystFunds : [];
  const funded = useCatalystTransfers(funds.length > 0)?.funds ?? [];
  if (!funds.length) return null;
  return (
    <ul className="space-y-space-2">
      {funds.map((fund) => {
        const { entities = [] } =
          funded.find((candidate) => candidate.fund === fund) ?? {};
        const handoff = recordHandoff(
          `https://${FUND_HOST}/funds/${fund}`,
          FUND_HOST,
        );
        const name = <span translate="no">{catalystFundName(fund)}</span>;
        return (
          <li key={fund} className="gap-space-1 flex flex-col items-start">
            {handoff ? (
              <ExternalLink
                handoff={handoff}
                label={t('fund', { fund: `${fund}` })}
              >
                {name}
              </ExternalLink>
            ) : (
              name
            )}
            {entities.length > 0 && (
              <FundedEntities fund={fund} entities={entities} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
