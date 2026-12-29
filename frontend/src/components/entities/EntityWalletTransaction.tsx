'use client';

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ActionId } from '@/components/governance/ActionId';
import { shortenVoterId } from '@/components/voters/voterPresentation';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import {
  metadataText,
  type ManagedWalletLink,
  type WalletLinkMetadata,
  type WalletLinkTransactionCost,
} from '@/lib/entityWalletLinks';
import {
  getTransactionCost,
  issueTransactionChallenge,
  WalletLinkRequestError,
  type TransactionRefusal,
} from '@/services/requests/entityWalletLinks';
import { LinkedWallet } from './LinkedWallet';
import { useEntityDate } from './useEntityDate';
import { useEntityTranslations } from './useEntityTranslations';

export type TransactionTarget = {
  /** `<transaction hash>#<index>` */
  action: string;
  stakeAddress: string;
  title: string;
  id: string;
};
/** What a challenge needs to be shown again: from the issue receipt, or from its Proof pending row. */
export type TransactionChallenge = {
  challengeId: string;
  metadata: WalletLinkMetadata;
  issuedAt: string;
  expiresAt: string;
  confirmations: number | null;
};
export const challengeOfRow = (
  row: ManagedWalletLink,
): TransactionChallenge | null =>
  row.state === 'proof_pending' && row.transaction
    ? {
        challengeId: row.id,
        metadata: row.transaction.metadata,
        issuedAt: row.issuedAt!,
        expiresAt: row.expiresAt!,
        confirmations: row.transaction.confirmations,
      }
    : null;

type Tracked =
  | { view: 'include' }
  | { view: 'found'; row: ManagedWalletLink }
  | { view: 'linked'; row: ManagedWalletLink }
  | { view: 'refused'; row: ManagedWalletLink }
  | { view: 'person'; row: ManagedWalletLink };
/**
 * Where a challenge stands, read from the manager's own links: its attempt
 * while it lives, then the link the checker or a reviewer published.
 */
export function trackChallenge(
  rows: ManagedWalletLink[] | undefined,
  challenge: TransactionChallenge,
  action: string,
): Tracked {
  const attempt = rows?.find((row) => row.id === challenge.challengeId);
  if (attempt?.state === 'proof_failed')
    return { view: 'refused', row: attempt };
  if (attempt?.state === 'waiting_for_person')
    return { view: 'person', row: attempt };
  if (attempt?.state === 'proof_pending')
    return attempt.transaction?.steps.found
      ? { view: 'found', row: attempt }
      : { view: 'include' };
  const link = rows?.find(
    (row) =>
      row.action.ref === action &&
      (row.state === 'linked' || row.state === 'last_confirmed') &&
      row.method?.startsWith('transaction') &&
      Date.parse(row.provedAt!) >= Date.parse(challenge.issuedAt),
  );
  return link ? { view: 'linked', row: link } : { view: 'include' };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Linked is done; a challenge still answerable is kept; anything else changed nothing. */
function closeOutcome(tracked: Tracked | null): 'unchanged' | 'kept' | 'done' {
  if (tracked?.view === 'linked') return 'done';
  if (
    tracked?.view === 'include' ||
    tracked?.view === 'found' ||
    tracked?.view === 'person'
  )
    return 'kept';
  return 'unchanged';
}

type Start =
  | { view: 'cost-loading' }
  | { view: 'cost'; cost: WalletLinkTransactionCost }
  | { view: 'issuing'; cost: WalletLinkTransactionCost }
  | { view: 'failed'; code: TransactionRefusal | 'cost' | 'issue' };
/** Refusals of a transaction proof with their own sentence (spec 17 section 8.4); the rest read as a signed message's. */
type TransactionFailure = Exclude<
  NonNullable<ManagedWalletLink['failure']>,
  'another_address_signed' | 'challenge_used'
>;
const refusalCode = (error: unknown) =>
  error instanceof WalletLinkRequestError ? error.code : null;

/**
 * Spec 17 section 8.2 steps 4 and 5: a script address proves control with its
 * own transaction. The cost is shown before anything is issued; the page shows
 * what to include and never builds, signs or submits a transaction.
 */
export function EntityWalletTransaction({
  slug,
  target,
  resume,
  links,
  onIssued,
  onClose,
  finalFocus,
}: {
  slug: string;
  target: TransactionTarget;
  /** A Proof pending challenge to show again; no request is made for it. */
  resume?: TransactionChallenge | null;
  /** The manager's links, read again while the dialog is open. */
  links: ManagedWalletLink[] | undefined;
  onIssued: () => void;
  onClose: (outcome: 'unchanged' | 'kept' | 'done') => void;
  finalFocus?: ComponentProps<typeof Modal>['finalFocus'];
}) {
  const t = useTranslations('entityWalletTransaction');
  const wallets = useTranslations('entityWallets');
  const signing = useTranslations('entityWalletSigning');
  const parts = useEntityTranslations();
  const date = useEntityDate();
  // The device's clock, read when the dialog opens and each minute after.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [challenge, setChallenge] = useState<TransactionChallenge | null>(
    resume ?? null,
  );
  const [start, setStart] = useState<Start>({ view: 'cost-loading' });
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState('');
  const attempt = useRef<AbortController | null>(null);
  const { action } = target;

  const needsCost = !challenge;
  useEffect(() => {
    if (!needsCost) return;
    const controller = new AbortController();
    attempt.current = controller;
    getTransactionCost(slug, action, controller.signal).then(
      (cost) => {
        if (!controller.signal.aborted) setStart({ view: 'cost', cost });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setStart({ view: 'failed', code: refusalCode(error) ?? 'cost' });
      },
    );
    return () => controller.abort();
  }, [slug, action, generation, needsCost]);
  useEffect(() => () => attempt.current?.abort(), []);

  async function issue() {
    if (start.view !== 'cost') return;
    // Its own controller: closing the dialog or starting again aborts it.
    const controller = new AbortController();
    attempt.current = controller;
    setStart({ view: 'issuing', cost: start.cost });
    try {
      const issued = await issueTransactionChallenge(
        slug,
        action,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setChallenge({
        challengeId: issued.challengeId,
        metadata: issued.metadata,
        issuedAt: issued.issuedAt,
        expiresAt: issued.expiresAt,
        confirmations: issued.confirmations,
      });
      onIssued();
    } catch (error) {
      if (!controller.signal.aborted)
        setStart({ view: 'failed', code: refusalCode(error) ?? 'issue' });
    }
  }
  function restart() {
    attempt.current?.abort();
    attempt.current = null;
    setChallenge(null);
    setNotice('');
    setStart({ view: 'cost-loading' });
    setGeneration((value) => value + 1);
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(signing('copied'));
    } catch {
      setNotice(signing('copyFailed'));
    }
  }

  const tracked = challenge ? trackChallenge(links, challenge, action) : null;
  const view = tracked?.view ?? start.view;
  const close = () => {
    if (start.view === 'issuing' && !challenge) return;
    attempt.current?.abort();
    onClose(closeOutcome(tracked));
  };
  const title = {
    'cost-loading': t('titles.cost'),
    cost: t('titles.cost'),
    issuing: t('titles.cost'),
    failed: t('titles.cost'),
    include: t('titles.include'),
    found: t('titles.found'),
    linked: t('titles.linked'),
    refused: t('titles.refused'),
    person: t('titles.person'),
  }[view];
  const network = signing(CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview');
  const cost =
    start.view === 'cost' || start.view === 'issuing' ? start.cost : null;
  const address = (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <h3 className="type-label text-text-secondary">{t('returnAddress')}</h3>
      <ActionId
        id={target.stakeAddress}
        displayId={shortenVoterId(target.stakeAddress)}
        copyLabel={parts('wallet.copyAddress', {
          address: target.stakeAddress,
        })}
        copiedMessage={parts('wallet.copied')}
      />
    </div>
  );
  const readers = (
    <section className="rounded-medium border-border-subtle gap-space-2 p-space-4 flex flex-col border">
      <h3 className="type-body-strong">{signing('publicHeading')}</h3>
      <p className="type-body-strong">{parts('wallet.statement')}</p>
      <p translate="no" lang="und">
        {target.title}
      </p>
      <p>{parts('wallet.method.transaction')}</p>
      <p>{parts('wallet.disclaimer')}</p>
    </section>
  );
  let badge = (
    <Badge kind="neutral" outlined>
      {t('badge')}
    </Badge>
  );
  if (view === 'person')
    badge = (
      <Badge kind="neutral" outlined mark="dot">
        {t('personBadge')}
      </Badge>
    );
  if (view === 'linked')
    badge = (
      <Badge kind="success" mark="tick">
        {wallets('states.linked')}
      </Badge>
    );
  const expires = challenge ? Date.parse(challenge.expiresAt) : 0;
  const left = expires - now;
  const timeLeft = (ms: number) => {
    if (ms <= 0) return t('expired');
    if (ms >= DAY) return t('daysLeft', { count: Math.floor(ms / DAY) });
    if (ms >= HOUR) return t('hoursLeft', { count: Math.floor(ms / HOUR) });
    return t('lessThanAnHour');
  };
  const windowDays = challenge
    ? Math.round((expires - Date.parse(challenge.issuedAt)) / DAY)
    : 0;

  let body: ReactNode = null;
  let actions: ReactNode = null;
  if (view === 'cost-loading') {
    body = (
      <p role="status" className="type-body">
        {t('costLoading')}
      </p>
    );
    actions = (
      <Button variant="secondary" onClick={close}>
        {wallets('cancel')}
      </Button>
    );
  } else if (view === 'failed' && start.view === 'failed') {
    body = (
      <Alert kind="danger" title={t('failedTitle')}>
        {t(`failures.${start.code}`)}
      </Alert>
    );
    actions = (
      <>
        {!['method_unavailable', 'proof_in_progress'].includes(start.code) && (
          <Button onClick={restart}>{wallets('retry')}</Button>
        )}
        <Button variant="secondary" onClick={close}>
          {wallets('cancel')}
        </Button>
      </>
    );
  } else if ((view === 'cost' || view === 'issuing') && cost) {
    body = (
      <>
        <p>{t('costLead')}</p>
        {cost.kind !== 'native_script' && <p>{t('personFirst')}</p>}
        {address}
        <section className="gap-space-2 flex flex-col" data-transaction-cost>
          <h3 className="type-body-strong">{t('costHeading')}</h3>
          <ul className="gap-space-1 ps-space-5 flex list-disc flex-col">
            <li>
              {t.rich(
                'fee',
                moneyValues({
                  amount: {
                    // An estimate, to a tenth of an ada.
                    value: (Number(cost.feeLovelace) / 1_000_000).toFixed(1),
                    context: 'plain',
                  },
                }),
              )}
            </li>
            {cost.depositLovelace && (
              <li>
                {t.rich(
                  'deposit',
                  moneyValues({
                    amount: {
                      lovelace: cost.depositLovelace,
                      context: 'plain',
                    },
                  }),
                )}
              </li>
            )}
            <li>{t('charge')}</li>
          </ul>
        </section>
        {readers}
      </>
    );
    actions = (
      <>
        <Button
          pending={view === 'issuing'}
          pendingLabel={t('issuing')}
          onClick={() => void issue()}
        >
          {t('issue')}
        </Button>
        <Button
          variant="secondary"
          disabled={view === 'issuing'}
          onClick={close}
        >
          {wallets('cancel')}
        </Button>
      </>
    );
  } else if (view === 'include' && challenge) {
    const text = metadataText(challenge.metadata);
    body = (
      <>
        <p>{t('includeLead')}</p>
        {address}
        <section className="gap-space-2 flex min-w-0 flex-col">
          <h3 className="type-body-strong">{t('includeHeading')}</h3>
          <ol className="gap-space-3 ps-space-5 flex min-w-0 list-decimal flex-col">
            <li>{t('includeKinds')}</li>
            <li className="gap-space-2 flex min-w-0 flex-col items-start">
              <span>{t('includeMetadata')}</span>
              <pre
                className="rounded-medium border-border-subtle bg-surface-sunken p-space-3 w-full min-w-0 border font-mono wrap-anywhere whitespace-pre-wrap select-text"
                translate="no"
                lang="en"
                dir="ltr"
                data-transaction-metadata
              >
                {text}
              </pre>
              <Button variant="secondary" onClick={() => void copy(text)}>
                {t('copyMetadata')}
              </Button>
            </li>
            <li>{t('includeWindow')}</li>
          </ol>
        </section>
        <p>
          {t('expires', {
            date: date(challenge.expiresAt),
            days: windowDays,
          })}{' '}
          <span data-transaction-left>{timeLeft(left)}</span>
        </p>
        <p>{t('notBuilt')}</p>
        {readers}
        <p role="status" className="type-body">
          <span
            aria-hidden="true"
            className="me-space-2 rounded-pill inline-block size-4 border-2 border-current border-e-transparent motion-safe:animate-spin"
          />
          {t('watching')}
        </p>
      </>
    );
    actions = (
      <Button variant="secondary" onClick={close}>
        {t('close')}
      </Button>
    );
  } else if (view === 'found' && tracked?.view === 'found') {
    const progress = tracked.row.transaction!;
    const needed = progress.confirmations ?? challenge?.confirmations;
    const steps = [
      ['found', t('steps.found')],
      ['authorised', t('steps.authorised')],
      [
        'deep',
        t('steps.deep'),
        needed ? t('depth', { depth: progress.depth ?? 0, needed }) : undefined,
      ],
    ] as const;
    body = (
      <>
        <p>{t('foundLead')}</p>
        <ol className="gap-space-3 flex flex-col" aria-label={t('stepsLabel')}>
          {steps.map(([key, label, detail]) => {
            const done = progress.steps[key];
            return (
              <li key={key} className="gap-space-3 flex items-start">
                <Badge
                  kind={done ? 'success' : 'neutral'}
                  outlined={!done}
                  mark={done ? 'tick' : 'ring'}
                >
                  {done ? t('done') : t('waiting')}
                </Badge>
                <span className="flex flex-col">
                  <span>{label}</span>
                  {detail && (
                    <span className="type-body-small text-text-secondary">
                      {detail}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        {progress.txHash && (
          <div className="gap-space-1 flex min-w-0 flex-col">
            <h3 className="type-label text-text-secondary">
              {t('transaction')}
            </h3>
            <ActionId
              id={progress.txHash}
              displayId={`${progress.txHash.slice(0, 16)}…${progress.txHash.slice(-8)}`}
              copyLabel={t('copyTransaction')}
              copiedMessage={parts('wallet.copied')}
            />
          </div>
        )}
      </>
    );
    actions = (
      <Button variant="secondary" onClick={close}>
        {t('close')}
      </Button>
    );
  } else if (view === 'linked' && tracked?.view === 'linked') {
    body = (
      <>
        <p>{t('linkedLead')}</p>
        {address}
        <h3 className="type-body-strong">{signing('publicHeading')}</h3>
        <LinkedWallet
          stakeAddress={tracked.row.stakeAddress}
          action={{
            title: target.title,
            href: `${governanceActionPath}/${encodeURIComponent(target.id)}`,
          }}
          method="transaction"
          provedAt={tracked.row.provedAt!}
          otherActions={tracked.row.sharedWithActions}
        />
      </>
    );
    actions = <Button onClick={close}>{signing('done')}</Button>;
  } else if (view === 'refused' && tracked?.view === 'refused') {
    const failure = tracked.row.failure!;
    body = (
      <Alert kind="danger" title={wallets('states.proof_failed')}>
        <p>
          {t.has(`refusals.${failure}`)
            ? t(`refusals.${failure as TransactionFailure}`)
            : wallets(`failures.${failure}`)}
        </p>
        {failure === 'refused_by_reviewer' && tracked.row.reason && (
          <p className="whitespace-pre-wrap">
            {t.rich('reviewerReason', {
              reason: tracked.row.reason,
              value: (chunks) => (
                <span translate="no" lang="und">
                  {chunks}
                </span>
              ),
            })}
          </p>
        )}
      </Alert>
    );
    actions = (
      <>
        <Button onClick={restart}>{wallets('startAgain')}</Button>
        <Button variant="secondary" onClick={close}>
          {t('close')}
        </Button>
      </>
    );
  } else if (view === 'person') {
    body = (
      <>
        <p>{t('personLead')}</p>
        {address}
      </>
    );
    actions = (
      <Button variant="secondary" onClick={close}>
        {t('close')}
      </Button>
    );
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      finalFocus={finalFocus}
      title={title}
      focusTitle
      largeTargets
      size="wallet"
      dismissible={view !== 'issuing'}
      hideCloseButton={view === 'issuing'}
    >
      <div
        className="gap-space-4 flex min-w-0 flex-col wrap-anywhere"
        data-transaction-view={view}
      >
        <div className="gap-space-2 flex flex-wrap items-center">
          {badge}
          {view !== 'linked' && <span>{network}</span>}
        </div>
        {body}
        <p aria-live="polite" className={notice ? undefined : 'sr-only'}>
          {notice}
        </p>
        {actions && (
          <div className="gap-space-3 flex flex-wrap [&>button]:max-w-full [&>button]:whitespace-normal">
            {actions}
          </div>
        )}
      </div>
    </Modal>
  );
}
