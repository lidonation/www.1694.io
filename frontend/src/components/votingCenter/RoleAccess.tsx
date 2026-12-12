'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  getVerifiedRoles,
  requestRoleChallenge,
  switchGovernanceRole,
  verifyGovernanceProof,
  type GovernanceRole,
  type GovernanceSession,
  type OfflineRole,
} from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';

export function RoleAccess({
  session,
  onSession,
}: {
  session?: GovernanceSession | null;
  onSession: (value: GovernanceSession) => void;
}) {
  const t = useTranslations('votingCenter.roleAccess');
  const s = useTranslations('votingCenter.roleSigning');
  const [role, setRole] = useState<OfflineRole>('spo');
  const [credential, setCredential] = useState('');
  const [signature, setSignature] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [challenge, setChallenge] =
    useState<Awaited<ReturnType<typeof requestRoleChallenge>>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const roles = useQuery({
    queryKey: [
      'voting-center',
      'verified-roles',
      session?.role,
      session?.credential,
    ],
    queryFn: getVerifiedRoles,
    retry: false,
  });
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const switchTo = (role: GovernanceRole) =>
    run(async () => onSession(await switchGovernanceRole(role)));
  return (
    <div className="base_container py-space-3 flex flex-col gap-3">
      {session && (
        <p className="type-label wrap-anywhere">
          {t('active', {
            role: t(session.role),
            credential: session.credential,
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {roles.data
          ?.filter((item) => item.role !== session?.role)
          .map((item) => (
            <Button
              key={item.role}
              variant="secondary"
              disabled={busy}
              onClick={() => void switchTo(item.role)}
            >
              {t(item.role)}
            </Button>
          ))}
      </div>
      <details>
        <summary className="type-label cursor-pointer">{t('add')}</summary>
        <div className="mt-3 flex flex-col items-start gap-3">
          {!challenge ? (
            <>
              <div className="flex flex-wrap gap-2">
                {(['spo', 'committee'] as const).map((item) => (
                  <Button
                    key={item}
                    variant="secondary"
                    disabled={busy}
                    aria-pressed={role === item}
                    onClick={() => {
                      setRole(item);
                      setCredential('');
                    }}
                  >
                    {t(item)}
                  </Button>
                ))}
              </div>
              <form
                className="flex w-full max-w-xl flex-col items-start gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () =>
                    setChallenge(
                      await requestRoleChallenge(role, credential.trim()),
                    ),
                  );
                }}
              >
                <Field
                  label={t('credential')}
                  required
                  maxLength={128}
                  value={credential}
                  disabled={busy}
                  onChange={(event) => setCredential(event.target.value)}
                />
                <Button type="submit" disabled={busy}>
                  {t('challenge')}
                </Button>
              </form>
            </>
          ) : (
            <form
              className="flex w-full max-w-xl flex-col items-start gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const next = await verifyGovernanceProof(challenge, {
                    signature: signature.trim(),
                    signatureKey: publicKey.trim(),
                  });
                  setChallenge(undefined);
                  setSignature('');
                  setPublicKey('');
                  onSession(next);
                });
              }}
            >
              <code
                className="block w-full wrap-anywhere"
                tabIndex={0}
              >{`cardano-signer sign --json --data-hex ${challenge.dataHex} --secret-key ${role === 'spo' ? 'cold.skey' : 'cc-hot.skey'}`}</code>
              <Field
                label={s('signature')}
                required
                pattern="[0-9a-fA-F]{128}"
                value={signature}
                disabled={busy}
                onChange={(event) => setSignature(event.target.value)}
              />
              <Field
                label={s('publicKey')}
                required
                pattern="[0-9a-fA-F]{64}"
                value={publicKey}
                disabled={busy}
                onChange={(event) => setPublicKey(event.target.value)}
              />
              <Button type="submit" disabled={busy}>
                {s('verify')}
              </Button>
              <Button
                type="button"
                variant="text"
                disabled={busy}
                onClick={() => {
                  setChallenge(undefined);
                  setSignature('');
                  setPublicKey('');
                  setFailed(false);
                }}
              >
                {t('back')}
              </Button>
            </form>
          )}
        </div>
      </details>
      {busy && <p role="status">{s('verifying')}</p>}
      {failed && (
        <Alert kind="danger" title={s('refused')}>
          {s('signatureRefused')}
        </Alert>
      )}
    </div>
  );
}
