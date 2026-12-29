'use client';

import { Money } from '@/components/formatting/Money';
import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import { useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { sessionGeneration } from '@/auth/sessionState';
import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { ExplorerLink } from '@/components/ui/ExternalLink';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useMyDonations } from '@/hooks/useMyDonations';
import { longDateValue } from '@/lib/valueFormatters';
import {
  requestDonorChallenge,
  reproofMatches,
  type DonorChallenge,
  type DonorNameChoice,
  type MyDonation,
} from '@/services/requests/donorNames';
import { shortHash, useWholeAdaText, wholeAda } from './donationFormat';
import { NameDonationDialog } from './NameDonationDialog';
import { RemoveDonorNameDialog } from './RemoveDonorNameDialog';

const band =
  'border-border-subtle bg-surface-raised rounded-medium grid justify-items-start gap-space-3 border p-space-4 sm:p-space-5';

type Dialog =
  | { kind: 'add'; donation: MyDonation }
  | { kind: 'remove'; donation: MyDonation; name: DonorNameChoice }
  | {
      kind: 'reprove';
      donation: MyDonation;
      name: DonorNameChoice;
      challenge: DonorChallenge;
    };

export function MyDonations() {
  const t = useTranslations('myDonations');
  const shell = useTranslations('shell');
  const { requestSignIn } = useAuth();
  const { query, queryKey, stake, generation } = useMyDonations();
  return (
    <div className="shell-container gap-space-5 py-space-6 sm:py-space-7 mx-auto grid max-w-4xl">
      <Breadcrumbs
        items={[{ href: '/', label: shell('home') }, { label: t('title') }]}
      />
      <div className="gap-space-2 grid">
        <h1 className="type-page-title">{t('title')}</h1>
        <p className="type-body text-text-secondary">{t('intro')}</p>
      </div>
      {stake ? (
        <SignedInDonations
          key={`${stake}:${generation}`}
          {...{ query, queryKey, stake, generation }}
        />
      ) : (
        <section className={band}>
          <h2 className="type-body-strong">{t('signInTitle')}</h2>
          <p>{t('signInBody')}</p>
          <OnlineButton onClick={() => requestSignIn()}>
            {t('signIn')}
          </OnlineButton>
        </section>
      )}
    </div>
  );
}

function SignedInDonations({
  query,
  queryKey,
  stake,
  generation,
}: ReturnType<typeof useMyDonations>) {
  const t = useTranslations('myDonations');
  const line = useTranslations('donorLine');
  const naming = useTranslations('donorNaming');
  const wallet = useTranslations('walletMenu');
  const locale = useLocale();
  const adaText = useWholeAdaText();
  const client = useQueryClient();
  const { disconnectWallet } = useWallet();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const fallback = useRef<HTMLButtonElement | null>(null);
  const removed = useRef(false);

  function open(next: Dialog, button: HTMLButtonElement) {
    opener.current = button;
    removed.current = false;
    setProofError(null);
    setDialog(next);
  }
  async function reprove(
    donation: MyDonation,
    name: DonorNameChoice,
    button: HTMLButtonElement,
  ) {
    setProofError(null);
    setPreparing(donation.reference);
    try {
      const challenge = await requestDonorChallenge({
        source: name.source,
        donations: [donation.reference],
      });
      if (sessionGeneration() !== generation || !button.isConnected) return;
      if (!reproofMatches(challenge, donation.reference, name)) {
        void query.refetch();
        setProofError(donation.reference);
        return;
      }
      open({ kind: 'reprove', donation, name, challenge }, button);
    } catch {
      if (sessionGeneration() === generation && button.isConnected)
        setProofError(donation.reference);
    } finally {
      setPreparing(null);
    }
  }
  function finalFocus() {
    return opener.current?.isConnected ? opener.current : fallback.current;
  }
  function close() {
    if (removed.current) finalFocus()?.focus();
    setDialog(null);
  }
  let content: ReactNode;
  if (query.data?.length) {
    content = (
      <ul className="gap-space-4 grid min-w-0">
        {query.data.map((donation) => {
          const {
            name,
            state,
            provedAt,
            method,
            transaction,
            reference,
            amount,
            date,
            epoch,
            otherWallets,
          } = donation;
          const confirmed =
            longDateValue(provedAt, locale) ?? line('dateUnknown');
          const summary = naming('donationSummary', {
            transaction: shortHash(transaction),
            amount: adaText(amount),
            date: longDateValue(date, locale) ?? line('dateUnknown'),
          });
          const stateLabel: Record<MyDonation['state'], string> = {
            named: t('named'),
            last_confirmed: line('lastConfirmed', { date: confirmed }),
            no_name: line('noName'),
          };
          const buttonName = (action: string) =>
            t('donationAction', { action, donation: summary });
          return (
            <li key={reference} className="min-w-0">
              <article className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-4 sm:p-space-5 grid min-w-0 border">
                <header className="gap-space-1 grid">
                  <h2 className="type-body-strong gap-x-space-3 gap-y-space-1 flex min-w-0 flex-wrap items-baseline">
                    <ExplorerLink
                      kind="transaction"
                      id={transaction}
                      label={shortHash(transaction)}
                    >
                      <bdi className="type-mono-small" translate="no">
                        {shortHash(transaction)}
                      </bdi>
                    </ExplorerLink>
                    <bdi>
                      <Money {...wholeAda(amount)} />
                    </bdi>
                  </h2>
                  <p className="type-caption text-text-secondary">
                    <time dateTime={date}>
                      {longDateValue(date, locale) ?? line('dateUnknown')}
                    </time>
                    {' · '}
                    {line('epoch', { epoch })}
                  </p>
                </header>
                <div className="gap-space-1 grid min-w-0 justify-items-start">
                  <Badge kind={state === 'named' ? 'success' : 'neutral'}>
                    {stateLabel[state]}
                  </Badge>
                  {name && (
                    <>
                      <div className="min-w-0 wrap-anywhere">
                        <Link href={name.href}>{name.name}</Link>
                      </div>
                      <p className="type-body-small">
                        {line('controlsWallet')}
                      </p>
                      <p className="type-caption text-text-secondary">
                        {line(
                          'drepProfileId' in name.source
                            ? 'drepProfile'
                            : 'entityProfile',
                        )}{' '}
                        ·{' '}
                        {method && (
                          <>
                            {line(
                              method === 'signed_message_offline'
                                ? 'signedMessageOffline'
                                : 'signedMessage',
                            )}{' '}
                            ·{' '}
                          </>
                        )}
                        {line('proved', { date: confirmed })}
                      </p>
                      {state === 'last_confirmed' && (
                        <p className="type-body-small">{t('staleProof')}</p>
                      )}
                    </>
                  )}
                  {otherWallets > 0 && (
                    <p className="type-body-small text-text-secondary">
                      {t('otherWallets')}
                    </p>
                  )}
                </div>
                <footer className="gap-space-2 flex flex-wrap">
                  {name ? (
                    <>
                      {state === 'last_confirmed' && (
                        <Button
                          aria-label={buttonName(t('reprove'))}
                          pending={preparing === reference}
                          disabled={
                            preparing !== null && preparing !== reference
                          }
                          onClick={(event) =>
                            void reprove(
                              donation,
                              name,
                              event.currentTarget as HTMLButtonElement,
                            )
                          }
                        >
                          {t('reprove')}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        disabled={preparing !== null}
                        aria-label={buttonName(naming('removeConfirm'))}
                        onClick={(event) =>
                          open(
                            { kind: 'remove', donation, name },
                            event.currentTarget as HTMLButtonElement,
                          )
                        }
                      >
                        {naming('removeConfirm')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      ref={
                        dialog?.donation.reference === reference
                          ? fallback
                          : undefined
                      }
                      aria-label={buttonName(line('addName'))}
                      disabled={preparing !== null}
                      onClick={(event) =>
                        open(
                          { kind: 'add', donation },
                          event.currentTarget as HTMLButtonElement,
                        )
                      }
                    >
                      {line('addName')}
                    </Button>
                  )}
                </footer>
                {proofError === reference && (
                  <p role="alert">{t('proofError')}</p>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    );
  } else if (query.data) {
    content = (
      <section className={band}>
        <h2 className="type-body-strong">{t('emptyTitle')}</h2>
        <p>{t('emptyBody')}</p>
        <Button
          variant="secondary"
          onClick={async () => {
            setLogoutFailed(false);
            try {
              await disconnectWallet();
            } catch {
              setLogoutFailed(true);
            }
          }}
        >
          {wallet('switchWallet')}
        </Button>
        {logoutFailed && <p role="alert">{wallet('signoutError')}</p>}
      </section>
    );
  } else if (query.isError) {
    content = (
      <div className={band}>
        <p role="alert">{t('loadError')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {wallet('retry')}
        </Button>
      </div>
    );
  } else {
    content = (
      <div>
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <div aria-hidden="true" aria-busy="true" className="gap-space-4 grid">
          <PlaceholderPanel className="min-h-40" />
          <PlaceholderPanel className="min-h-40" />
        </div>
      </div>
    );
  }
  function renderDialog() {
    if (!dialog) return null;
    if (dialog.kind === 'remove')
      return (
        <RemoveDonorNameDialog
          donation={dialog.donation}
          name={dialog.name.name}
          address={stake}
          onClose={close}
          finalFocus={finalFocus}
          onRemoved={() => {
            removed.current = true;
            client.setQueryData<MyDonation[]>(queryKey, (rows) =>
              rows?.map((row): MyDonation =>
                row.reference === dialog.donation.reference
                  ? {
                      ...row,
                      state: 'no_name',
                      name: null,
                      provedAt: null,
                      method: null,
                    }
                  : row,
              ),
            );
          }}
        />
      );
    return (
      <NameDonationDialog
        row={{
          ...dialog.donation,
          occurredAt: dialog.donation.date,
          wallets: [],
        }}
        reproof={dialog.kind === 'reprove' ? dialog : undefined}
        onClose={close}
        finalFocus={finalFocus}
      />
    );
  }
  return (
    <>
      <div className="gap-space-1 grid min-w-0">
        <p className="type-caption text-text-secondary">{t('signedInWith')}</p>
        <p className="type-mono-small wrap-anywhere" dir="ltr" translate="no">
          {stake}
        </p>
      </div>
      <div data-content-reveal={query.isSuccess ? '' : undefined}>
        {content}
      </div>
      {renderDialog()}
    </>
  );
}
