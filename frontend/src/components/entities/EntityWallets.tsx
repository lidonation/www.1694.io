'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { ActionId } from '@/components/governance/ActionId';
import { shortenVoterId } from '@/components/voters/voterPresentation';
import { useEntityTranslations } from './useEntityTranslations';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { StatePanel } from '@/components/ui/StatePanel';
import { LoadingPlaceholder } from '@/components/ui/LoadingPlaceholder';
import { inputBase } from '@/components/ui/classes';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import type { EntityProfile } from '@/lib/entityProfile';
import {
  withdrawReasonSchema,
  type ManagedWalletLink,
  type WalletLinkAction,
} from '@/lib/entityWalletLinks';
import {
  getManagedWalletLinks,
  getWalletLinkActions,
  withdrawWalletLink,
} from '@/services/requests/entityWalletLinks';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import { EntityOwnerAccess } from './EntityOwnership';
import { EntityProfileHeader } from './EntityProfile';
import { EntityWalletSigning } from './EntityWalletSigning';
import {
  challengeOfRow,
  EntityWalletTransaction,
  type TransactionChallenge,
} from './EntityWalletTransaction';
import { LinkedWallet } from './LinkedWallet';
import { useEntityDate } from './useEntityDate';
import { EntityTieRequest } from './EntityTieRequest';
import { EntityPendingTies } from './EntityPendingTies';
import type { PendingTie } from '@/services/requests/actionTies';

type SigningTarget = {
  action: string;
  stakeAddress: string;
  title: string;
  id: string;
};
const toSigningTarget = ({
  action,
  stakeAddress,
}: Pick<WalletLinkAction, 'action' | 'stakeAddress'>): SigningTarget => ({
  action: action.ref,
  stakeAddress,
  title: action.title || action.id,
  id: action.id,
});

const signAgainLabels: Partial<
  Record<ManagedWalletLink['state'], 'proveAgain' | 'continue' | 'startAgain'>
> = {
  last_confirmed: 'proveAgain',
  proof_pending: 'continue',
  proof_failed: 'startAgain',
};
type TransactionStart = {
  target: SigningTarget;
  resume: TransactionChallenge | null;
  /** A challenge was issued in this dialog. */
  issued?: boolean;
};

const marks = {
  linked: 'tick',
  last_confirmed: 'dash',
  proof_pending: 'ring',
  proof_failed: 'square',
  waiting_for_person: 'dot',
  withdrawn: 'dash',
  revoked: 'square',
} as const;
function WalletRow({
  row,
  onWithdraw,
  onSign,
  onTransaction,
}: {
  row: ManagedWalletLink;
  onWithdraw: (row: ManagedWalletLink, trigger: HTMLElement) => void;
  onSign: (target: SigningTarget, trigger: HTMLElement) => void;
  onTransaction: (start: TransactionStart, trigger: HTMLElement) => void;
}) {
  const t = useTranslations('entityWallets');
  const date = useEntityDate();
  const format = useFormatter();
  const parts = useEntityTranslations();
  const active = row.state === 'linked' || row.state === 'last_confirmed';
  const label =
    row.state === 'last_confirmed'
      ? t('lastConfirmed', { date: date(row.provedAt!) })
      : t(`states.${row.state}`);
  const badge = (
    <Badge
      kind={row.state === 'linked' ? 'success' : 'neutral'}
      mark={marks[row.state]}
      outlined={row.state !== 'linked'}
    >
      {label}
    </Badge>
  );
  const actionLabel = signAgainLabels[row.state];
  // A script address answers with its own transaction (spec 17 section 8.4); a
  // pending one opens its challenge again without asking for a new one.
  const statusAction = actionLabel && (
    <Button
      variant="secondary"
      onClick={(event) =>
        row.kind === 'key'
          ? onSign(toSigningTarget(row), event.currentTarget)
          : onTransaction(
              {
                target: toSigningTarget(row),
                resume: challengeOfRow(row),
              },
              event.currentTarget,
            )
      }
    >
      {t(actionLabel)}
    </Button>
  );
  const actionHref = `${governanceActionPath}/${encodeURIComponent(row.action.id)}`;
  return (
    <section
      aria-label={label}
      data-managed-wallet={row.state}
      className={
        active
          ? 'min-w-0'
          : 'border-border-subtle bg-surface-raised rounded-medium p-space-5 gap-space-3 flex min-w-0 flex-col items-start border wrap-anywhere'
      }
    >
      {active ? (
        <LinkedWallet
          showHandle
          stakeAddress={row.stakeAddress}
          action={{
            title: row.action.title || row.action.id,
            href: actionHref,
          }}
          method={
            row.method?.startsWith('transaction')
              ? 'transaction'
              : 'signed-message'
          }
          provedAt={row.provedAt!}
          otherActions={row.sharedWithActions}
          header={row.state === 'linked' ? badge : undefined}
        >
          {row.method === 'signed_message_offline' && (
            <p className="type-body-small">{t('offline')}</p>
          )}
          {statusAction}
          <div className="gap-space-3 flex w-full min-w-0 flex-col items-stretch md:flex-row md:flex-wrap md:items-start">
            <Button
              variant="secondary"
              onClick={(event) => onWithdraw(row, event.currentTarget)}
            >
              {t('withdraw')}
            </Button>
          </div>
        </LinkedWallet>
      ) : (
        <>
          {badge}
          <ActionId
            id={row.stakeAddress}
            displayId={shortenVoterId(row.stakeAddress)}
            copyLabel={parts('wallet.copyAddress', {
              address: row.stakeAddress,
            })}
            copiedMessage={parts('wallet.copied')}
          />
          <Link href={actionHref}>
            <span translate="no" lang="und">
              {row.action.title || row.action.id}
            </span>
          </Link>
          {row.state === 'proof_pending' && (
            <p className="type-body-small">
              {t('pendingDates', {
                issued: format.dateTime(new Date(row.issuedAt!), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
                expires: format.dateTime(new Date(row.expiresAt!), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </p>
          )}
          {row.state === 'proof_failed' && (
            <p className="type-body-small">{t(`failures.${row.failure!}`)}</p>
          )}
          {row.state === 'waiting_for_person' && (
            <p className="type-body-small">{t('personReason')}</p>
          )}
          {(row.state === 'withdrawn' || row.state === 'revoked') && (
            <>
              <time className="type-body-small" dateTime={row.endedAt!}>
                {date(row.endedAt!)}
              </time>
              <p
                className="type-body-small whitespace-pre-wrap"
                translate="no"
                lang="und"
              >
                {row.reason}
              </p>
              <p className="type-body-small">{t('ended')}</p>
            </>
          )}
          {statusAction}
        </>
      )}
    </section>
  );
}

function ChooseAction({
  slug,
  cacheScope,
  onSign,
  onTransaction,
  onTie,
}: {
  slug: string;
  cacheScope: string;
  onSign: (target: SigningTarget) => void;
  onTransaction: (target: SigningTarget) => void;
  onTie: () => void;
}) {
  const t = useTranslations('entityWallets');
  const query = useQuery({
    queryKey: ['entity-wallet-actions', slug, cacheScope],
    queryFn: ({ signal }) => getWalletLinkActions(slug, signal),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return (
    <div className="gap-space-4 flex min-w-0 flex-col wrap-anywhere">
      <p>{t('chooseLead')}</p>
      {query.isPending && (
        <LoadingPlaceholder label={t('loadingActions')}>
          <span />
        </LoadingPlaceholder>
      )}
      {query.isError && (
        <StatePanel
          title={t('actionsFailed')}
          actions={[
            {
              variant: 'secondary',
              children: t('retry'),
              onClick: () => void query.refetch(),
            },
          ]}
        >
          {t('failedBody')}
        </StatePanel>
      )}
      {query.data?.length === 0 && <p>{t('noActions')}</p>}
      {query.data && (
        <ul className="gap-space-3 flex min-w-0 flex-col">
          {query.data.map((option) => (
            <li
              key={option.action.ref}
              className="border-border-subtle rounded-medium p-space-4 gap-space-2 flex min-w-0 flex-col border"
            >
              <p className="type-body-strong" translate="no" lang="und">
                {option.action.title || option.action.id}
              </p>
              <p className="type-body-small" translate="no" lang="und">
                {option.stakeAddress}
              </p>
              <p className="type-body-small">{t(`methods.${option.kind}`)}</p>
              <Button
                variant="secondary"
                onClick={() =>
                  option.kind === 'key'
                    ? onSign(toSigningTarget(option))
                    : onTransaction(toSigningTarget(option))
                }
              >
                {t('continue')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="border-border-subtle pt-space-4 border-t">
        <Button variant="secondary" onClick={onTie}>
          {t('unlisted')}
        </Button>
        <p className="type-body-small mt-space-2">{t('unlistedBody')}</p>
      </div>
    </div>
  );
}

export function EntityWalletsContent({
  slug,
  cacheScope = 'verification',
  name,
  onWithdraw,
}: {
  slug: string;
  cacheScope?: string;
  /** The entity's public name, quoted in the tie request. */
  name: string;
  onWithdraw?: () => void;
}) {
  const t = useTranslations('entityWallets');
  const transactionCopy = useTranslations('entityWalletTransaction');
  const client = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const [askingTie, setAskingTie] = useState(false);
  const [signing, setSigning] = useState<SigningTarget | null>(null);
  const [transaction, setTransaction] = useState<TransactionStart | null>(null);
  const enteringSigning = useRef(false);
  const newLinkButton = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<ManagedWalletLink | null>(null);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const trigger = useRef<HTMLElement | null>(null);
  const request = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const query = useQuery({
    queryKey: ['entity-wallet-links', slug, cacheScope],
    queryFn: ({ signal }) => getManagedWalletLinks(slug, signal),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    // The chain is checked every two minutes; a dialog showing a challenge follows it.
    refetchInterval:
      transaction && (transaction.resume || transaction.issued)
        ? 30_000
        : false,
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);
  function refreshAfterSigning() {
    for (const queryKey of [
      ['entity-wallet-links', slug, cacheScope],
      ['entity-profile', slug],
      ['entity-record', slug],
    ]) {
      void client.invalidateQueries({ queryKey });
    }
  }
  function cancelChoosing() {
    setChoosing(false);
    setMessage(t('unchanged'));
  }
  function cancel() {
    if (request.current) return;
    setSelected(null);
    setReason('');
    setFailed(false);
    setMessage(t('unchanged'));
  }
  async function withdraw() {
    if (!selected || request.current) return;
    const parsed = withdrawReasonSchema.safeParse(reason);
    if (!parsed.success) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailed(false);
    try {
      const ended = await withdrawWalletLink(
        slug,
        selected.id,
        parsed.data,
        controller.signal,
      );
      if (!alive.current || controller.signal.aborted) return;
      // Cancel stale private reads before publishing the committed receipt.
      await client.cancelQueries({
        queryKey: ['entity-wallet-links', slug, cacheScope],
        exact: true,
      });
      if (!alive.current || controller.signal.aborted) return;
      client.setQueryData<ManagedWalletLink[]>(
        ['entity-wallet-links', slug, cacheScope],
        (old) => old?.map((row) => (row.id === ended.id ? ended : row)),
      );
      // Cancel older reads so they cannot restore the link after the committed withdrawal.
      await Promise.all(
        ['entity-profile', 'entity-record'].map((name) =>
          client.cancelQueries({ queryKey: [name, slug] }),
        ),
      );
      client.removeQueries({ queryKey: ['entity-record', slug] });
      const publicProfile = await getEntityProfile(slug);
      if (!alive.current) return;
      client.setQueryData(['entity-profile', slug], publicProfile);
      setSelected(null);
      setReason('');
      setMessage(t('withdrawn'));
      onWithdraw?.();
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      request.current = null;
      if (alive.current) setPending(false);
    }
  }
  return (
    <section
      aria-label={t('title')}
      className="gap-space-5 flex max-w-215 min-w-0 flex-col wrap-anywhere [&_button]:min-h-11 [&_button]:max-w-full [&_button]:min-w-11 [&_button]:whitespace-normal"
    >
      <h2 className="sr-only" data-wallets-heading tabIndex={-1}>
        {t('title')}
      </h2>
      <p className="type-body">{t('lead')}</p>
      <p className="type-body-small" aria-live="polite" aria-atomic="true">
        {message}
      </p>
      {query.isPending && (
        <LoadingPlaceholder label={t('loading')}>
          <span />
        </LoadingPlaceholder>
      )}
      {query.isError && (
        <StatePanel
          title={t('failed')}
          actions={[
            {
              variant: 'secondary',
              children: t('retry'),
              onClick: () => void query.refetch(),
            },
          ]}
        >
          {t('failedBody')}
        </StatePanel>
      )}
      {query.isSuccess && (
        <>
          {query.data.length === 0 && (
            <StatePanel title={t('empty')}>{t('optional')}</StatePanel>
          )}
          <div className="flex min-w-0 [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal">
            <Button
              ref={newLinkButton}
              onClick={(event) => {
                trigger.current = event.currentTarget;
                enteringSigning.current = false;
                setMessage('');
                setChoosing(true);
              }}
            >
              {t('link')}
            </Button>
          </div>
          {query.data.map((row) => (
            <WalletRow
              key={row.id}
              row={row}
              onSign={(target, control) => {
                trigger.current = control;
                setMessage('');
                setSigning(target);
              }}
              onTransaction={(start, control) => {
                trigger.current = control;
                setMessage('');
                setTransaction(start);
              }}
              onWithdraw={(value, control) => {
                trigger.current = control;
                setSelected(value);
                setReason('');
                setFailed(false);
                setMessage('');
              }}
            />
          ))}
        </>
      )}
      <EntityPendingTies slug={slug} cacheScope={cacheScope} />
      {askingTie && (
        <EntityTieRequest
          slug={slug}
          name={name}
          onClose={() => setAskingTie(false)}
          finalFocus={() => newLinkButton.current}
          onSent={(receipt) => {
            const queryKey = ['entity-pending-ties', slug, cacheScope];
            void client.cancelQueries({ queryKey, exact: true }).then(() => {
              client.setQueryData<PendingTie[]>(queryKey, (old) => [
                ...(old ?? []).filter((row) => row.id !== receipt.id),
                receipt,
              ]);
              void client.invalidateQueries({ queryKey });
            });
          }}
        />
      )}
      <Modal
        open={choosing}
        onOpenChange={(open) => {
          if (!open) cancelChoosing();
        }}
        title={t('choose')}
        size="preferences"
        focusTitle
        largeTargets
        finalFocus={() => (enteringSigning.current ? null : trigger.current)}
        actions={
          <Button variant="secondary" onClick={cancelChoosing}>
            {t('cancel')}
          </Button>
        }
      >
        {choosing && (
          <ChooseAction
            slug={slug}
            cacheScope={cacheScope}
            onTie={() => {
              enteringSigning.current = true;
              setChoosing(false);
              setAskingTie(true);
            }}
            onSign={(target) => {
              enteringSigning.current = true;
              setChoosing(false);
              setSigning(target);
            }}
            onTransaction={(target) => {
              enteringSigning.current = true;
              setChoosing(false);
              setTransaction({ target, resume: null });
            }}
          />
        )}
      </Modal>
      {signing && (
        <EntityWalletSigning
          key={signing.action}
          slug={slug}
          target={signing}
          onActivity={refreshAfterSigning}
          finalFocus={() =>
            trigger.current?.isConnected
              ? trigger.current
              : newLinkButton.current
          }
          onClose={(cancelled) => {
            setSigning(null);
            if (cancelled) setMessage(t('nothingLinked'));
          }}
        />
      )}
      {transaction && (
        <EntityWalletTransaction
          key={`${transaction.target.action}:${transaction.resume?.challengeId ?? 'new'}`}
          slug={slug}
          target={transaction.target}
          resume={transaction.resume}
          links={query.data}
          onIssued={() => {
            setTransaction((open) => open && { ...open, issued: true });
            refreshAfterSigning();
          }}
          finalFocus={() =>
            trigger.current?.isConnected
              ? trigger.current
              : newLinkButton.current
          }
          onClose={(outcome) => {
            setTransaction(null);
            refreshAfterSigning();
            if (outcome === 'unchanged') setMessage(t('nothingLinked'));
            if (outcome === 'kept') setMessage(transactionCopy('kept'));
          }}
        />
      )}
      <Modal
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
        title={t('withdrawTitle')}
        size="preferences"
        focusTitle
        largeTargets
        dismissible={!pending}
        hideCloseButton={pending}
        finalFocus={() =>
          trigger.current?.isConnected
            ? trigger.current
            : document.querySelector<HTMLElement>('[data-wallets-heading]')
        }
        actions={
          <>
            <Button
              disabled={
                !withdrawReasonSchema.safeParse(reason).success || pending
              }
              pending={pending}
              pendingLabel={t('withdrawing')}
              onClick={() => void withdraw()}
              data-agent-confirm={t('withdrawBody')}
            >
              {t('confirm')}
            </Button>
            <Button variant="secondary" disabled={pending} onClick={cancel}>
              {t('cancel')}
            </Button>
          </>
        }
      >
        {selected && (
          <div className="gap-space-4 flex min-w-0 flex-col wrap-anywhere">
            <p>{t('withdrawBody')}</p>
            <p className="type-body-strong" translate="no" lang="und">
              {selected.action.title || selected.action.id}
            </p>
            <p className="type-body-small" translate="no" lang="und">
              {selected.stakeAddress}
            </p>
            <p>{t('recordKeeps')}</p>
            <Field>
              <FieldLabel className="type-label">{t('reason')}</FieldLabel>
              <Textarea
                value={reason}
                onValueChange={setReason}
                maxLength={1000}
                required
                disabled={pending}
                className={`${inputBase} rounded-medium px-space-3 py-space-2 min-h-28 w-full`}
              />
              <FieldDescription className="type-body-small text-text-secondary">
                {t('reasonHelp')}
              </FieldDescription>
            </Field>
            {failed && (
              <Alert kind="danger" title={t('withdrawFailed')}>
                {t('withdrawFailedBody')}
              </Alert>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

function PrivateWallets({ slug, name }: { slug: string; name: string }) {
  const router = useRouter();
  const { accountInfo } = useAuth();
  const identity =
    accountInfo?.stakeKeyBech32 || accountInfo?.addressBech32 || '';
  const cacheScope = `${identity}:${sessionGeneration()}`;
  return (
    <EntityWalletsContent
      cacheScope={cacheScope}
      name={name}
      onWithdraw={() => router.refresh()}
      key={`${slug}:${identity}:${sessionGeneration()}`}
      slug={slug}
    />
  );
}
export function EntityWallets({ profile }: { profile: EntityProfile }) {
  const t = useTranslations('entityProfile');
  return (
    <article className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('directory'), href: entityDirectoryPath },
          { label: profile.identity.name.value },
        ]}
      />
      <EntityProfileHeader profile={profile} />
      <EntityOwnerAccess fallback={null}>
        <PrivateWallets
          slug={profile.slug}
          name={profile.identity.name.value}
        />
      </EntityOwnerAccess>
    </article>
  );
}
