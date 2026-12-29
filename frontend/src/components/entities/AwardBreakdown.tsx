'use client';

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import type { AwardItem } from '@/lib/entityProfile';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { proposalPath } from '@/lib/proposalDetail';

function AwardName({ item, entity }: { item: AwardItem; entity: string }) {
  const t = useTranslations('entityProfile');
  if (!('id' in item))
    return item.kind === 'catalyst'
      ? t('funds.breakdown.catalyst')
      : t('funds.breakdown.entity', { name: entity });
  const { kind, id, title } = item;
  // A proposal without a title is in no round's list, so it has no page.
  if (kind === 'proposal' && title === null) return id;
  return (
    <Link
      href={
        kind === 'action'
          ? `${governanceActionPath}/${encodeURIComponent(id)}`
          : proposalPath(id)
      }
    >
      {title === null ? (
        t('actions.titleUnavailable')
      ) : (
        <span lang="und" translate="no">
          {title}
        </span>
      )}
    </Link>
  );
}

/** The awards behind one total, so a reader can check the sum (#908). */
export function AwardBreakdown({
  items,
  metric,
  entity,
}: {
  items: AwardItem[];
  metric: string;
  entity: string;
}) {
  const t = useTranslations('entityProfile.funds.breakdown');
  if (!items.length) return null;
  return (
    <Collapsible>
      <CollapsibleTrigger
        aria-label={t('showOf', { metric })}
        className={`type-label text-action-primary min-h-11 text-start underline ${focusRing}`}
      >
        {t('show')}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ul className="flex min-w-0 flex-col">
          {items.map((item, index) => (
            <li
              // Two funding programs can each have a proposal with the same ID.
              key={index}
              data-award-item
              className="border-border-subtle py-space-3 gap-space-1 type-body-small flex min-w-0 flex-col items-start border-t wrap-anywhere"
            >
              {'id' in item && (
                <span className="type-caption text-text-secondary">
                  {t(item.kind)}
                </span>
              )}
              <span className="min-w-0">
                <AwardName item={item} entity={entity} />
              </span>
              {'amount' in item ? (
                <Money
                  value={item.amount.amount}
                  currency={item.amount.ticker}
                  context="signing"
                />
              ) : (
                <span className="text-text-secondary">
                  {t(`notCounted.${item.notCounted}`)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}
