'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import { Tabs } from '@/components/ui/Tabs';
import {
  ACTION_TABS_ID,
  hasWorkDone,
  isWorkDonePath,
  scrollToActionTabs,
  showActionTab,
} from '@/lib/actionWorkTab';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { useActionCardTranslations } from './ActionCard';
import { ActionAbstract } from './GovernanceActionIdentity';
import { WorkDone } from '@/components/actionWork/WorkDone';

function FundedActionTabs({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useTranslations('governanceActionWork');
  const cards = useActionCardTranslations();
  const work = isWorkDonePath(usePathname());
  const arrivedAtWork = useRef(work);
  useEffect(() => {
    if (arrivedAtWork.current) scrollToActionTabs();
  }, []);
  return (
    <div
      id={ACTION_TABS_ID}
      tabIndex={-1}
      className={cx('min-w-0 scroll-mt-24', focusRing)}
    >
      <Tabs
        label={t('tabs')}
        value={work ? 'work' : 'asks'}
        onValueChange={(next) => showActionTab(next === 'work')}
        tabs={[
          {
            value: 'asks',
            label: cards('asks'),
            // Search engines read the text whichever tab is open.
            keepMounted: true,
            content: <ActionAbstract record={record} />,
          },
          {
            value: 'work',
            label: t('title'),
            content: <WorkDone id={record.id} treasury={record.treasury} />,
          },
        ]}
      />
    </div>
  );
}

/** What an action asks for and, once the money was approved, what came of it. */
export function GovernanceActionTabs({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  return hasWorkDone(record) ? (
    <FundedActionTabs record={record} />
  ) : (
    <ActionAbstract record={record} />
  );
}
