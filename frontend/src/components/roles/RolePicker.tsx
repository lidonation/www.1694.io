'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MenuItem, MenuSeparator } from '@ui-sdk/react/menu';
import type {
  GovernanceSession,
  GovernanceRole,
} from '@/auth/governanceSession';
import { Link } from '@/navigation';
import { PATHS } from '@/constants/paths';
import { Icon } from '@/components/ui/Icon';
import { menuRole, PICKER_ROLES } from './roleMenu';

type RoleStatus = 'active' | 'verified' | 'available';

/**
 * The wallet menu's role picker: it slides up in place of the menu. Each role
 * is active, verified (one press makes it active) or signed in from the
 * global popup.
 */
export function RolePicker({
  rowClass,
  active,
  verified,
  loading,
  signedIn,
  hasDrepKey,
  onBack,
  error,
}: {
  rowClass: string;
  active: GovernanceSession | null;
  verified: GovernanceSession[];
  loading: boolean;
  signedIn: boolean;
  hasDrepKey: boolean;
  onBack: (event: Event) => void;
  error?: ReactNode;
}) {
  const t = useTranslations('votingCenter.roleAccess');
  function status(role: GovernanceRole): RoleStatus {
    if (active && menuRole(active.role) === role) return 'active';
    if (verified.some((item) => menuRole(item.role) === role))
      return 'verified';
    return 'available';
  }
  return (
    <div className="wallet-role-picker" data-testid="wallet-role-picker">
      <MenuItem
        value="roles-back"
        onSelect={onBack}
        className={`${rowClass} data-highlighted:bg-state-hover text-text-secondary gap-space-2`}
      >
        <Icon name="chevron-left" size={16} />
        {t('pickerBack')}
      </MenuItem>
      <div className="px-space-4 pt-space-1 pb-space-3">
        <p className="type-body-strong">{t('choose')}</p>
        <p className="type-caption text-text-secondary">{t('chooseBody')}</p>
      </div>
      <div aria-busy={loading || undefined}>
        {PICKER_ROLES.map((role) => {
          const state = status(role);
          return (
            <MenuItem
              key={role}
              value={`role:${role}`}
              data-role={role}
              data-status={state}
              className={`${rowClass} data-highlighted:bg-state-hover gap-space-3 items-start justify-between`}
            >
              <span className="flex min-w-0 flex-col">
                <span className="type-body-strong">{t(role)}</span>
                <span className="type-caption text-text-secondary">
                  {t(`hint.${role}`)}
                </span>
              </span>
              <span
                className={`type-caption-strong px-space-2 py-space-1 rounded-pill shrink-0 ${
                  state === 'active'
                    ? 'bg-action-primary text-action-on-primary'
                    : 'border-border-subtle text-text-secondary border'
                }`}
              >
                {t(`status.${state}`)}
              </span>
            </MenuItem>
          );
        })}
      </div>
      {signedIn && !hasDrepKey && status('drep') === 'available' && (
        <MenuItem
          value="drep-offline-claim"
          render={<Link href={PATHS.drepList} />}
          className={`${rowClass} data-highlighted:bg-state-hover`}
        >
          {t('findDrepToClaim')}
        </MenuItem>
      )}
      {active && (
        <>
          <MenuSeparator className="border-border-subtle my-space-2 border-t" />
          <p className="type-caption text-text-secondary px-space-4 pb-space-1 wrap-anywhere">
            {t('active', {
              role: t(active.role),
              credential: active.credential,
            })}
          </p>
          <MenuItem
            value="role-signout"
            className={`${rowClass} text-status-danger data-highlighted:bg-state-hover`}
          >
            {t('signOutRoles')}
          </MenuItem>
        </>
      )}
      {error}
    </div>
  );
}
