'use client';
import { useState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { useEntityOwnership } from '@/hooks/useEntityOwnership';
import { readClaim } from '@/services/requests/entityClaims';
import { type OwnClaim } from '@/lib/entityClaim';
import { entityPath } from '@/lib/entityRoutes';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { EntityClaimForm } from './EntityClaimForm';
import { EntityClaimResend } from './EntityClaimResend';

export function EntityClaim({
  slug,
  name,
  domain,
  claimed,
}: {
  slug: string;
  name: string;
  domain: string | null;
  claimed: boolean;
}) {
  const auth = useAuth();
  const key = `${auth.accountInfo?.stakeKeyBech32 ?? 'visitor'}:${sessionGeneration()}`;
  return (
    <EntityClaimSession
      key={key}
      slug={slug}
      name={name}
      domain={domain}
      claimed={claimed}
    />
  );
}
function EntityClaimSession({
  slug,
  name,
  domain,
  claimed,
}: {
  slug: string;
  name: string;
  domain: string | null;
  claimed: boolean;
}) {
  const t = useTranslations('entityClaim');
  const { isAuthenticated, isAuthenticating, sessionChange, requestSignIn } =
    useAuth();
  const access = useEntityOwnership(slug, claimed);
  const [sent, setSent] = useState<OwnClaim | null>(null);
  const [own, setOwn] = useState<OwnClaim | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [newClaim, setNewClaim] = useState(false);
  const id = access.claim?.id;
  useEffect(() => {
    let active = true;
    if (id)
      readClaim(id)
        .then((value) => {
          if (active) setOwn(value);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  if (isAuthenticating || sessionChange) return <p>{t('checking')}</p>;
  if (!isAuthenticated)
    return (
      <>
        <p className="type-body">{t('signInBody')}</p>
        <OnlineButton onClick={() => requestSignIn()}>
          {t('signIn')}
        </OnlineButton>
      </>
    );
  if (access.state === 'checking') return <p>{t('checking')}</p>;
  if (access.state === 'unavailable' || failed)
    return (
      <>
        <Alert kind="warning" title={t('failedTitle')}>
          {t('readFailed')}
        </Alert>
        <Button
          onClick={() => {
            setFailed(false);
            setAttempt((x) => x + 1);
            void access.retry();
          }}
        >
          {t('retry')}
        </Button>
      </>
    );
  if (sent || (own && !newClaim))
    return (
      <>
        <EntityClaimReceipt claim={(sent ?? own)!} slug={slug} />
        {own?.state === 'declined' && (
          <Button onClick={() => setNewClaim(true)}>{t('newClaim')}</Button>
        )}
      </>
    );
  if (id && !own) return <p>{t('checking')}</p>;
  const managed = claimed || access.state === 'not-manager';
  return (
    <div className="gap-space-8 grid items-start lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {managed && (
        <div className="max-w-2xl lg:col-span-2" data-entity-claim-managed>
          <Alert kind="warning" title={t('managedTitle', { name })}>
            {t('managedBody')}
          </Alert>
        </div>
      )}
      <EntityClaimForm
        slug={slug}
        name={name}
        domain={domain}
        address={access.address}
        onSent={setSent}
      />
      <aside className="lg:sticky-rail border-border-subtle bg-surface-raised gap-space-3 p-space-5 rounded-medium flex flex-col border">
        <h2 className="type-title-sm">{t('checkTitle')}</h2>
        <p className="type-body-small">{t('checkBody')}</p>
      </aside>
    </div>
  );
}
export function EntityClaimReceipt({
  claim,
  slug,
}: {
  claim: OwnClaim;
  slug: string;
}) {
  const t = useTranslations('entityClaim');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="gap-space-4 flex flex-col items-start">
      <h2 className="type-title-md" tabIndex={-1} ref={heading}>
        {t(`states.${claim.state}`)}
      </h2>
      {claim.state === 'submitted' || claim.state === 'in_review' ? (
        <>
          <p>{t('sentBody')}</p>
          <p>
            {claim.emailConfirmedAt
              ? t('confirmedBody')
              : t('checkEmail', { email: claim.email })}
          </p>
        </>
      ) : (
        <p>{t('private')}</p>
      )}
      <dl className="gap-space-3 flex flex-col wrap-anywhere">
        {(
          ['code', 'name', 'role', 'email', 'publishedCodeUrl', 'note'] as const
        ).map((key) => (
          <div key={key}>
            <dt className="type-label">{t(key)}</dt>
            <dd className="type-body whitespace-pre-wrap" translate="no">
              {claim[key] || t('none')}
            </dd>
          </div>
        ))}
      </dl>
      {claim.reason && (
        <p translate="no" lang="und" className="whitespace-pre-wrap">
          {claim.reason}
        </p>
      )}
      {!claim.emailConfirmedAt && claim.state === 'submitted' && (
        <EntityClaimResend id={claim.id} />
      )}
      <Button variant="secondary" href={entityPath(slug)}>
        {t('backProfile')}
      </Button>
    </section>
  );
}
