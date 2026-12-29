'use client';

import { useTranslations } from 'next-intl';
import { Menu } from '@/components/ui/Menu';
import { cx, focusRing } from '@/components/ui/classes';
import {
  profileTabPath,
  profileTabsFor,
  type ProfileTab,
} from '@/lib/profileTabs';
import { useStickyTabs } from '@/hooks/useStickyTabs';
import { Link, useRouter } from '@/navigation';

// Each destination is its own page, so these are links with aria-current. The
// ui-sdk Tabs keep role="tab" even when rendered as links, which is wrong here.
export function ProfileNav({
  drepId,
  current,
}: {
  drepId: string;
  current: ProfileTab;
}) {
  const t = useTranslations('profileFrame');
  const router = useRouter();
  const bar = useStickyTabs<HTMLElement>();
  const tabs = profileTabsFor(drepId).map((tab) => ({
    value: tab,
    label: t(`tabs.${tab}`),
    href: profileTabPath(drepId, tab),
  }));
  return (
    <nav
      ref={bar}
      aria-label={t('sections')}
      data-profile-nav=""
      className="bg-surface-page tablet:pb-0 py-space-2 sticky top-0 z-20"
    >
      <ul className="border-border-subtle tablet:flex gap-space-6 hidden max-w-full border-b">
        {tabs.map((tab) => (
          <li key={tab.value} className="flex">
            <Link
              href={tab.href}
              aria-current={tab.value === current ? 'page' : undefined}
              className={cx(
                'type-label text-text-secondary pt-space-1 pb-space-3 relative block shrink-0 font-normal whitespace-nowrap no-underline',
                'after:absolute after:inset-x-0 after:bottom-0 after:h-0.75',
                'ui-hover:text-text-primary aria-[current=page]:text-text-primary aria-[current=page]:after:bg-action-primary aria-[current=page]:font-semibold',
                focusRing,
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="tablet:hidden">
        <Menu
          trigger={t('section', { tab: t(`tabs.${current}`) })}
          align="start"
          items={tabs.map(({ value, label }) => ({ value, label }))}
          selected={current}
          onSelect={(value) => {
            const tab = tabs.find((item) => item.value === value);
            if (tab && tab.value !== current) router.push(tab.href);
          }}
        />
      </div>
    </nav>
  );
}
