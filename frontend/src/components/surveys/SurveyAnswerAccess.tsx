import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  getVerifiedRoles,
  switchGovernanceRole,
  type GovernanceSession,
} from '@/auth/governanceSession';
import {
  menuRole,
  openWalletMenu,
  startRoleSignIn,
} from '@/components/roles/roleMenu';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { useSetGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { useAuth } from '@/context/authContext';
import { drepKeyHash } from '@/lib/cardano/address';
import { roles } from './surveyPresentation';

type SurveyRole = (typeof roles)[number];

export function useScriptDRep(session?: GovernanceSession | null) {
  const { accountInfo } = useAuth();
  const id = accountInfo?.dRepInfo?.dRepIdBech32;
  return Boolean(
    (id && !drepKeyHash(id)) ||
    (session?.role === 'drep' &&
      session.credential &&
      !drepKeyHash(session.credential)),
  );
}

export function SurveyAnswerAccess({
  tags,
  session,
  scriptDRep,
  onAnswer,
}: {
  tags?: number[] | null;
  session?: GovernanceSession | null;
  scriptDRep: boolean;
  onAnswer: () => void;
}) {
  const t = useTranslations('surveyDetail');
  const a = useTranslations('surveyDetail.answerForm');
  const { accountInfo, walletApi, isAuthenticated } = useAuth();
  const setSession = useSetGovernanceSession();
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState(false);
  const eligible = roles.filter(
    (role, tag) => tags?.includes(tag) && !(role === 'drep' && scriptDRep),
  );
  const active = eligible.find(
    (role) => session && role === menuRole(session.role),
  );
  const verified = useQuery({
    queryKey: [
      'survey-answer-roles',
      session?.role,
      session?.credential,
      session?.expiresAt,
    ],
    queryFn: getVerifiedRoles,
    enabled: Boolean(session),
    retry: false,
  });
  const verifiedRoles = eligible.filter(
    (role) =>
      role === active ||
      verified.data?.some((item) => menuRole(item.role) === role),
  );
  const signInRoles = eligible.filter(
    (role) =>
      !verifiedRoles.includes(role) &&
      ((role === 'keyholder' && walletApi) ||
        (role === 'stakeholder' &&
          (accountInfo?.stakeKeyBech32 || session?.role === 'delegator')) ||
        (role === 'drep' && accountInfo?.dRepInfo?.dRepIdBech32)),
  );
  async function activate(role: SurveyRole) {
    if (switching || active === role) return;
    setError(false);
    setSwitching(true);
    try {
      const verifiedRole =
        verified.data?.find((item) => item.role === role) ??
        verified.data?.find((item) => menuRole(item.role) === role);
      const next = await switchGovernanceRole(verifiedRole?.role ?? role);
      if (menuRole(next.role) !== role || !next.credential)
        throw new Error('role_mismatch');
      setSession(next);
    } catch {
      setError(true);
    } finally {
      setSwitching(false);
    }
  }
  return (
    <div className="gap-space-3 grid justify-items-start">
      {scriptDRep && tags?.includes(0) && <p>{a('scriptDrep')}</p>}
      {active ? (
        <>
          {verifiedRoles.length > 1 && (
            <>
              <RadioGroup
                label={a('answerAs')}
                value={active}
                disabled={switching}
                options={verifiedRoles.map((role) => ({
                  value: role,
                  label: t(`roles.${role}`),
                }))}
                onValueChange={(value) => {
                  const role = verifiedRoles.find((item) => item === value);
                  if (role) void activate(role);
                }}
              />
              <p>{a('separateRoles')}</p>
            </>
          )}
          <Button type="button" disabled={switching} onClick={onAnswer}>
            {t('answer')}
          </Button>
        </>
      ) : (
        <p className={session ? 'sr-only' : undefined}>
          {t(session ? 'notEligible' : 'signIn')}
        </p>
      )}
      {!active &&
        verifiedRoles.map((role) => (
          <Button
            key={role}
            type="button"
            variant="secondary"
            disabled={switching}
            onClick={() => void activate(role)}
          >
            {a('signInAs', { role: t(`roles.${role}`) })}
          </Button>
        ))}
      {signInRoles.map((role) => (
        <Button
          key={role}
          type="button"
          variant="secondary"
          disabled={switching}
          onClick={() =>
            isAuthenticated ? startRoleSignIn(role) : openWalletMenu('roles')
          }
        >
          {a('signInAs', { role: t(`roles.${role}`) })}
        </Button>
      ))}
      {!session && !signInRoles.length && eligible.length > 0 && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => openWalletMenu('roles')}
        >
          {a('openRoles')}
        </Button>
      )}
      <p
        aria-live="polite"
        className={error ? 'text-status-danger' : 'sr-only'}
      >
        {error && a('switchFailed')}
      </p>
    </div>
  );
}
