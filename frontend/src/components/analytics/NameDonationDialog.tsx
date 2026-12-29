'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button as UiButton } from '@ui-sdk/react/button';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { FieldLegend, FieldSet } from '@ui-sdk/react/field';
import {
  Checkbox as UiCheckbox,
  CheckboxIndicator,
} from '@ui-sdk/react/checkbox';
import { Money, moneyValues } from '@/components/formatting/Money';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import { cx, focusRing } from '@/components/ui/classes';
import { statusClasses } from '@/components/ui/statusClasses';
import { useAuth } from '@/context/authContext';
import { useMyDonations } from '@/hooks/useMyDonations';
import { useWallet } from '@/context/globalContext';
import { longDateValue } from '@/lib/valueFormatters';
import { showDonorName } from '@/lib/donorNameCache';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import {
  donorNamesQueryKey,
  donorRefusalCode,
  donorSessionEnded,
  getDonorNameChoices,
  proveDonorName,
  requestDonorChallenge,
  reproofMatches,
  type DonorChallenge,
  type DonorNameChoice,
  type MyDonation,
} from '@/services/requests/donorNames';
import { OfflineSigning } from '@/components/signing/OfflineSigning';
import {
  PreviewPanel,
  SignedMessage,
  SigningBadges,
} from '@/components/signing/SignedMessage';
import {
  signChallenge,
  signerStakeAddress,
} from '@/components/signing/walletSignature';
import type { SignedProof } from '@/components/signing/signing.types';
import { DialogSection } from './DialogSection';
import { DonorLine } from './DonorLine';
import {
  shortAddress,
  shortHash,
  useWholeAdaText,
  wholeAda,
} from './donationFormat';
import type { TreasuryDonation, TreasuryDonorWallet } from './treasury.types';

type Outcome =
  'cancelled' | 'expired' | 'couldNotSave' | 'challengeFailed' | 'otherAddress';
type Step =
  | { kind: 'choose' }
  | { kind: 'already'; challenge: DonorChallenge }
  | { kind: 'sign'; challenge: DonorChallenge }
  | { kind: 'waiting'; challenge: DonorChallenge }
  | { kind: 'offline'; challenge: DonorChallenge }
  | {
      kind: 'named';
      donations: string[];
      provedAt: string;
      method: SignedProof['method'];
    }
  | { kind: 'outcome'; outcome: Outcome; signer?: string | null }
  | { kind: 'refused'; reason: 'didNotPay' | 'script' | 'noStake' }
  | { kind: 'signIn' };

export interface NameDonationDialogProps {
  row: Pick<
    TreasuryDonation,
    'reference' | 'transaction' | 'amount' | 'occurredAt' | 'wallets'
  >;
  reproof?: { name: DonorNameChoice; challenge: DonorChallenge };
  onClose: () => void;
  finalFocus?: () => HTMLElement | null;
  /** My donations (#543); "View my donations" shows only once it exists. */
  myDonationsHref?: string;
}

function Notice({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div
      className={cx(
        'rounded-medium gap-space-1 px-space-4 py-space-3 grid border',
        statusClasses.danger,
      )}
    >
      {title ? <p className="type-label">{title}</p> : null}
      <p className="type-body-small text-text-primary">{children}</p>
    </div>
  );
}

export function NameDonationDialog({
  row,
  onClose,
  finalFocus,
  myDonationsHref,
  reproof,
}: NameDonationDialogProps) {
  const t = useTranslations('donorNaming');
  const s = useTranslations('signedMessage');
  const line = useTranslations('donorLine');
  const locale = useLocale();
  const adaText = useWholeAdaText();
  const client = useQueryClient();
  const { isAuthenticated, accountInfo, walletApi, requestSignIn } = useAuth();
  const { disconnectWallet } = useWallet();
  const stake = accountInfo?.stakeKeyBech32 ?? '';
  const signedIn = isAuthenticated && Boolean(stake);
  const { query: mine, generation } = useMyDonations();
  const names = useQuery({
    queryKey: [...donorNamesQueryKey, 'names', stake, generation],
    queryFn: ({ signal }) => getDonorNameChoices(signal),
    enabled: signedIn && !reproof,
    staleTime: 0,
  });
  const [step, setStep] = useState<Step>(
    reproof
      ? { kind: 'sign', challenge: reproof.challenge }
      : { kind: 'choose' },
  );
  const [chosen, setChosen] = useState<string | null>(null);
  // The name in the issued challenge: what is signed, saved and shown afterwards.
  const [signing, setSigning] = useState<DonorNameChoice | null>(null);
  const [selected, setSelected] = useState<string[]>([row.reference]);
  const [busy, setBusy] = useState(false);
  const nameLabel = useId();
  const attempt = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const choices = names.data ?? [];
  const choiceKey = (choice: DonorNameChoice) => choice.id;
  const name =
    reproof?.name ??
    choices.find((choice) => choiceKey(choice) === chosen) ??
    choices[0];
  const signed = signing ?? name;
  const ownWallet = row.wallets.find(
    (wallet) => wallet.stakeAddress && wallet.stakeAddress === stake,
  );
  const address =
    ownWallet?.address || accountInfo?.addressBech32 || stake || '';
  const summary = (donation: {
    transaction: string;
    amount: string;
    date: string;
  }) =>
    t.rich('donationSummary', {
      transaction: shortHash(donation.transaction),
      ...moneyValues({ amount: wholeAda(donation.amount) }),
      date: longDateValue(donation.date, locale) ?? line('dateUnknown'),
    });
  const rowSummary = summary({
    transaction: row.transaction,
    amount: row.amount,
    date: row.occurredAt,
  });
  const previewWallet = (
    choice: Pick<DonorNameChoice, 'name' | 'href' | 'source'>,
    provedAt: string,
    method: SignedProof['method'] = 'signed_message',
  ): TreasuryDonorWallet => ({
    address,
    additionalAddressCount: 0,
    stakeAddress: stake,
    cannotCarryName: null,
    name: {
      text: choice.name,
      kind: 'drepProfileId' in choice.source ? 'drep' : 'entity',
      href: choice.href,
      method,
      provedAt,
      lastConfirmed: false,
    },
  });
  const preview = (wallet: TreasuryDonorWallet) => (
    <div className="gap-space-1 grid">
      <DonorLine wallet={wallet} preview />
      <p className="type-caption text-text-secondary">{t('notWhy')}</p>
    </div>
  );

  const stale = (id: number) => !mounted.current || id !== attempt.current;
  const refuse = (
    error: unknown,
    stage: 'challenge' | 'save',
    proof?: SignedProof,
    networkId = 1,
  ) => {
    const code = donorRefusalCode(error);
    if (code === 'wrong_session' || donorSessionEnded(error))
      return setStep({ kind: 'signIn' });
    if (code === 'wallet_did_not_pay')
      return setStep({ kind: 'refused', reason: 'didNotPay' });
    if (code === 'script_address')
      return setStep({ kind: 'refused', reason: 'script' });
    if (code === 'invalid_address')
      return setStep({ kind: 'refused', reason: 'noStake' });
    if (code === 'challenge_expired')
      return setStep({ kind: 'outcome', outcome: 'expired' });
    if (code === 'another_address_signed')
      return setStep({
        kind: 'outcome',
        outcome: 'otherAddress',
        signer: proof
          ? signerStakeAddress(proof.signatureKey, networkId)
          : null,
      });
    setStep({
      kind: 'outcome',
      outcome: stage === 'challenge' ? 'challengeFailed' : 'couldNotSave',
    });
  };

  const requestChallenge = async () => {
    if (!name || !selected.length) return;
    // Pin the choice: a refetch must not change the name being signed.
    setChosen(choiceKey(name));
    setSigning(name);
    const id = ++attempt.current;
    setBusy(true);
    try {
      const challenge = await requestDonorChallenge({
        source: name.source,
        donations: selected,
      });
      if (stale(id)) return;
      if (reproof && !reproofMatches(challenge, row.reference, name)) {
        void mine.refetch();
        setStep({ kind: 'outcome', outcome: 'challengeFailed' });
        return;
      }
      setStep(
        challenge.replacements.length && !reproof
          ? { kind: 'already', challenge }
          : { kind: 'sign', challenge },
      );
    } catch (error) {
      if (!stale(id)) refuse(error, 'challenge');
    } finally {
      if (!stale(id)) setBusy(false);
    }
  };

  const save = async (challenge: DonorChallenge, proof: SignedProof) => {
    const id = ++attempt.current;
    setBusy(true);
    try {
      const named = await proveDonorName(proof);
      if (stale(id)) return;
      if (signed)
        showDonorName(
          client,
          named.donations,
          stake,
          previewWallet(signed, named.provedAt, proof.method).name,
        );
      setStep({ kind: 'named', ...named, method: proof.method });
    } catch (error) {
      if (!stale(id)) refuse(error, 'save', proof, challenge.networkId);
    } finally {
      if (!stale(id)) setBusy(false);
    }
  };

  const sign = async (challenge: DonorChallenge) => {
    const id = ++attempt.current;
    setStep({ kind: 'waiting', challenge });
    const result = await signChallenge(walletApi, challenge);
    if (stale(id)) return;
    if (result.kind === 'declined')
      return setStep({ kind: 'outcome', outcome: 'cancelled' });
    if (result.kind === 'cannot_sign')
      return setStep({ kind: 'offline', challenge });
    await save(challenge, result.proof);
  };

  const close = () => {
    attempt.current++;
    onClose();
  };
  const closeButton = (label = t('close')) => (
    <Button variant="secondary" onClick={close}>
      {label}
    </Button>
  );
  const retry = (
    <Button pending={busy} onClick={() => void requestChallenge()}>
      {s('getNew')}
    </Button>
  );
  const badges = <SigningBadges networkId={CONFIGURED_NETWORK_ID} />;

  let title: string;
  let body: ReactNode;
  let actions: ReactNode;
  let announce: string | null = null;

  const loading = signedIn && (names.isPending || mine.isPending);
  const loadFailed = signedIn && (names.isError || mine.isError);
  const paid = mine.data?.some(
    (donation) => donation.reference === row.reference,
  );
  const currentStep = ():
    Step | { kind: 'refused'; reason: 'didNotPay' } | { kind: 'noName' } => {
    if (!signedIn) return { kind: 'signIn' };
    if (step.kind !== 'choose' || loading || loadFailed) return step;
    if (!paid) return { kind: 'refused', reason: 'didNotPay' };
    if (!choices.length) return { kind: 'noName' };
    return step;
  };
  const current = currentStep();

  if (current.kind === 'signIn') {
    title = t('signInTitle');
    body = (
      <div className="gap-space-4 grid">
        <p>{t('signInBody')}</p>
        <DialogSection label={t('donation')}>
          <p className="type-mono-small wrap-anywhere">{rowSummary}</p>
        </DialogSection>
      </div>
    );
    actions = (
      <>
        <Button
          onClick={() => {
            // Sign-in returns focus to what was focused when it was asked for.
            finalFocus?.()?.focus();
            requestSignIn({ kind: 'name-donation', reference: row.reference });
            close();
          }}
        >
          {t('signIn')}
        </Button>
        <Button variant="text" onClick={close}>
          {t('cancel')}
        </Button>
      </>
    );
  } else if (current.kind === 'choose' && (loading || loadFailed)) {
    title = t('chooseTitle');
    body = loadFailed ? (
      <Notice>{t('loadFailed')}</Notice>
    ) : (
      <p role="status">{t('loading')}</p>
    );
    actions = loadFailed ? (
      <>
        <Button
          onClick={() => {
            void names.refetch();
            void mine.refetch();
          }}
        >
          {t('retry')}
        </Button>
        {closeButton()}
      </>
    ) : (
      closeButton(t('cancel'))
    );
  } else if (current.kind === 'refused') {
    const reason = current.reason;
    if (reason === 'didNotPay') {
      title = t('didNotPayTitle');
      body = (
        <div className="gap-space-4 grid">
          <p>{t('didNotPayBody')}</p>
          <DialogSection label={t('signedInAs')}>
            <p
              className="type-mono-small wrap-anywhere"
              title={stake}
              translate="no"
            >
              {shortAddress(stake, 14)}
            </p>
          </DialogSection>
          {row.wallets.length > 0 && (
            <DialogSection label={t('paidFrom')}>
              <ul className="gap-space-1 grid">
                {row.wallets.map((wallet) => (
                  <li
                    key={wallet.stakeAddress ?? wallet.address}
                    className="type-mono-small wrap-anywhere"
                    title={wallet.address}
                    translate="no"
                  >
                    {shortAddress(wallet.address)}
                  </li>
                ))}
              </ul>
            </DialogSection>
          )}
        </div>
      );
      actions = (
        <>
          <Button
            onClick={() => {
              close();
              void disconnectWallet()
                .catch(() => undefined)
                .then(() =>
                  requestSignIn({
                    kind: 'name-donation',
                    reference: row.reference,
                  }),
                );
            }}
          >
            {t('switchWallet')}
          </Button>
          {closeButton()}
        </>
      );
    } else {
      const kind = reason === 'script' ? 'script' : 'no_stake_key';
      const shown =
        row.wallets.find((wallet) => wallet.cannotCarryName === kind)
          ?.address ?? address;
      title = t(reason === 'script' ? 'scriptTitle' : 'noStakeTitle');
      body = (
        <div className="gap-space-4 grid">
          <p>{t(reason === 'script' ? 'scriptBody' : 'noStakeBody')}</p>
          <DialogSection label={t('address')}>
            <p
              className="type-mono-small wrap-anywhere"
              title={shown}
              translate="no"
            >
              {shortAddress(shown)}
            </p>
          </DialogSection>
        </div>
      );
      actions = closeButton();
    }
  } else if (current.kind === 'noName') {
    title = t('noNameTitle');
    const drep = accountInfo?.dRepInfo?.dRepIdBech32;
    body = (
      <div className="gap-space-4 grid">
        <p>{t('noNameBody')}</p>
        <ul className="gap-space-3 grid">
          {drep ? (
            <li className="gap-space-1 ps-space-4 grid">
              <Button
                variant="text"
                onClick={() => {
                  close();
                  requestSignIn({ kind: 'claim', drepId: drep });
                }}
              >
                {t('claimDrep')}
              </Button>
              <span className="type-caption text-text-secondary">
                {t('claimDrepHint')}
              </span>
            </li>
          ) : null}
          <li className="gap-space-1 ps-space-4 grid">
            <Link href={entityDirectoryPath}>{t('findEntity')}</Link>
            <span className="type-caption text-text-secondary">
              {t('findEntityHint')}
            </span>
          </li>
        </ul>
      </div>
    );
    actions = closeButton();
  } else if (current.kind === 'choose') {
    title = t('chooseTitle');
    const donations = mine.data ?? [];
    const selectable = (donation: MyDonation) =>
      donation.reference === row.reference || !donation.name;
    body = (
      <div className="gap-space-5 grid">
        <FieldSet className="gap-space-2 grid min-w-0">
          <FieldLegend
            id={nameLabel}
            className="type-caption text-text-secondary"
          >
            {t('nameLabel')}
          </FieldLegend>
          <RadioGroup
            aria-labelledby={nameLabel}
            value={name ? choiceKey(name) : null}
            onValueChange={(value) => {
              if (typeof value === 'string') setChosen(value);
            }}
            className="gap-space-2 grid"
          >
            {choices.map((choice) => (
              <label
                key={choiceKey(choice)}
                className="rounded-medium border-border-control has-data-checked:border-action-primary has-data-checked:bg-surface-sunken gap-space-3 px-space-4 py-space-2 flex min-h-16 cursor-pointer items-center border has-data-checked:border-2"
              >
                <Radio
                  value={choiceKey(choice)}
                  className={cx(
                    'border-border-control bg-surface-raised data-checked:border-action-primary rounded-pill flex size-6 shrink-0 items-center justify-center border',
                    focusRing,
                  )}
                >
                  <RadioIndicator className="bg-action-primary rounded-pill size-3" />
                </Radio>
                <span className="grid min-w-0">
                  <span className="type-body-strong wrap-anywhere">
                    {choice.name}
                  </span>
                  <span className="type-caption text-text-secondary">
                    {t(
                      'drepProfileId' in choice.source
                        ? 'drepChoice'
                        : 'entityChoice',
                    )}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </FieldSet>
        <FieldSet className="gap-space-2 grid min-w-0">
          <FieldLegend className="type-caption text-text-secondary">
            {t('donationsLabel')}
          </FieldLegend>
          <p
            className="type-mono-small text-text-secondary"
            title={stake}
            translate="no"
          >
            {shortAddress(stake, 16, 4)}
          </p>
          <ul className="divide-border-subtle grid divide-y">
            {donations.map((donation) => {
              const enabled = selectable(donation);
              const checked = enabled && selected.includes(donation.reference);
              const date =
                longDateValue(donation.date, locale) ?? line('dateUnknown');
              return (
                <li key={donation.reference} className="py-space-3">
                  <label
                    className={cx(
                      'gap-x-space-3 grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start',
                      enabled ? 'cursor-pointer' : 'cursor-not-allowed',
                    )}
                  >
                    <UiCheckbox
                      checked={checked}
                      disabled={!enabled}
                      aria-label={t('donationName', {
                        transaction: donation.transaction,
                        amount: adaText(donation.amount),
                        date,
                      })}
                      onCheckedChange={(next) =>
                        setSelected((list) =>
                          next === true
                            ? [...list, donation.reference]
                            : list.filter((ref) => ref !== donation.reference),
                        )
                      }
                      className={cx(
                        'rounded-small border-border-control bg-surface-raised flex size-6 shrink-0 items-center justify-center border',
                        'data-checked:border-action-primary data-checked:bg-action-primary data-checked:text-action-on-primary',
                        'data-disabled:bg-border-subtle data-disabled:border-transparent',
                        focusRing,
                      )}
                    >
                      <CheckboxIndicator className="flex">
                        <Icon name="check" size={16} />
                      </CheckboxIndicator>
                    </UiCheckbox>
                    <span className="gap-space-1 grid min-w-0">
                      <span
                        className={cx(
                          'type-mono-small',
                          !enabled && 'text-text-secondary',
                        )}
                        translate="no"
                      >
                        {shortHash(donation.transaction)}
                      </span>
                      <span className="type-caption text-text-secondary">
                        {t('donationDate', { date, epoch: donation.epoch })}
                      </span>
                      {donation.otherWallets > 0 ? (
                        <span className="type-caption">
                          {t('otherWallets', { count: donation.otherWallets })}
                        </span>
                      ) : null}
                      {!enabled && donation.name ? (
                        <span className="type-caption">
                          {t('alreadyShows', { name: donation.name.name })}
                        </span>
                      ) : null}
                    </span>
                    <span className="type-body-small tabular-nums">
                      <Money {...wholeAda(donation.amount)} tooltip={false} />
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </FieldSet>
        {name ? (
          <PreviewPanel label={s('previewLabel')}>
            {preview(previewWallet(name, ''))}
          </PreviewPanel>
        ) : null}
        <section
          className={cx(
            'rounded-medium gap-space-2 px-space-4 py-space-3 grid border',
            statusClasses.info,
          )}
        >
          <h3 className="type-label text-text-primary">{t('beforeTitle')}</h3>
          <ul className="type-body-small text-text-primary gap-space-2 ps-space-5 grid list-disc">
            <li>{t('beforeChoice')}</li>
            <li>{t('beforePublic')}</li>
            <li>{t('beforeRemove')}</li>
          </ul>
        </section>
      </div>
    );
    actions = (
      <>
        <Button
          pending={busy}
          disabled={!selected.length || !name}
          onClick={() => void requestChallenge()}
        >
          {t('continue')}
        </Button>
        <Button variant="text" onClick={close}>
          {t('cancel')}
        </Button>
      </>
    );
  } else if (current.kind === 'already') {
    title = t('alreadyTitle');
    const replaced =
      current.challenge.replacements.find(
        (r) => r.reference === row.reference,
      ) ?? current.challenge.replacements[0];
    let existing: TreasuryDonorWallet | null = null;
    if (ownWallet?.name && replaced.reference === row.reference)
      existing = ownWallet;
    else if (replaced.name)
      existing = previewWallet(replaced.name, replaced.provedAt ?? '');
    body = (
      <div className="gap-space-4 grid">
        <p>{t('alreadyBody')}</p>
        {existing ? (
          <PreviewPanel label={t('shownNow')}>{preview(existing)}</PreviewPanel>
        ) : null}
      </div>
    );
    actions = (
      <>
        <Button
          onClick={() =>
            setStep({ kind: 'sign', challenge: current.challenge })
          }
        >
          {t('replaceWith', { name: signed?.name ?? '' })}
        </Button>
        {closeButton(t('keepCurrent'))}
      </>
    );
  } else if (current.kind === 'sign' || current.kind === 'waiting') {
    const waiting = current.kind === 'waiting';
    title = t(waiting ? 'waitingTitle' : 'signTitle');
    body = (
      <div className="gap-space-4 grid">
        <SignedMessage
          challenge={current.challenge}
          intro={t(waiting ? 'waitingIntro' : 'signIntro')}
          preview={signed ? preview(previewWallet(signed, '')) : undefined}
        />
        {waiting ? null : (
          <UiButton
            className={cx(
              'type-label text-action-primary rounded-small ui-hover:text-action-primary-hover min-h-11 w-fit cursor-pointer text-start underline underline-offset-4',
              focusRing,
            )}
            onClick={() =>
              setStep({ kind: 'offline', challenge: current.challenge })
            }
          >
            {s('cannotSign')}
          </UiButton>
        )}
      </div>
    );
    actions = (
      <>
        <Button
          pending={waiting}
          pendingLabel={s('waiting')}
          onClick={() => void sign(current.challenge)}
        >
          {s('sign')}
        </Button>
        <Button variant="text" onClick={close}>
          {t('cancel')}
        </Button>
      </>
    );
  } else if (current.kind === 'offline') {
    title = s('offlineTitle');
    body = (
      <OfflineSigning
        challenge={current.challenge}
        busy={busy}
        onProof={(proof) => void save(current.challenge, proof)}
        footnote={<p className="type-caption">{t('cannotSignNote')}</p>}
      />
    );
    actions = (
      <Button variant="text" onClick={close}>
        {t('cancel')}
      </Button>
    );
  } else if (current.kind === 'named') {
    title = t('namedTitle');
    announce = title;
    const shown = signed
      ? previewWallet(signed, current.provedAt, current.method)
      : null;
    const one =
      current.donations.length === 1
        ? (mine.data?.find((d) => d.reference === current.donations[0]) ?? null)
        : null;
    body = (
      <div className="gap-space-4 grid">
        <div>
          <Badge kind="success">{t('namedBadge')}</Badge>
        </div>
        <p>
          {t('namedBody', {
            name: signed?.name ?? '',
            count: current.donations.length,
          })}
        </p>
        {one ? (
          <DialogSection label={t('donation')}>
            <p className="type-mono-small wrap-anywhere">{summary(one)}</p>
          </DialogSection>
        ) : null}
        {shown ? (
          <PreviewPanel label={t('shownNow')}>{preview(shown)}</PreviewPanel>
        ) : null}
      </div>
    );
    actions = (
      <>
        <Button onClick={close}>{t('done')}</Button>
        {myDonationsHref ? (
          <Button variant="secondary" href={myDonationsHref}>
            {t('viewMine')}
          </Button>
        ) : null}
      </>
    );
  } else {
    const outcome = current.outcome;
    const titles: Record<Outcome, string> = {
      cancelled: t('cancelledTitle'),
      expired: t('expiredTitle'),
      couldNotSave: t('couldNotSaveTitle'),
      challengeFailed: t('couldNotSaveTitle'),
      otherAddress: t('otherAddressTitle'),
    };
    title = titles[outcome];
    announce = title;
    let detail: ReactNode;
    if (outcome === 'cancelled') detail = <p>{t('cancelledBody')}</p>;
    else if (outcome === 'expired') detail = <p>{t('expiredBody')}</p>;
    else if (outcome === 'otherAddress')
      detail = (
        <Notice title={t('proofFailed')}>
          {current.signer
            ? t('otherAddressBody', {
                signer: shortAddress(current.signer, 14),
                expected: shortAddress(stake, 16, 4),
              })
            : t('otherAddressUnknown', {
                expected: shortAddress(stake, 16, 4),
              })}
        </Notice>
      );
    else
      detail = (
        <Notice title={t('nothingNamed')}>
          {t(
            outcome === 'challengeFailed'
              ? 'challengeFailedBody'
              : 'couldNotSaveBody',
          )}
        </Notice>
      );
    body = (
      <div className="gap-space-4 grid">
        {badges}
        {detail}
      </div>
    );
    actions = (
      <>
        {retry}
        {closeButton()}
      </>
    );
  }

  if (
    announce === null &&
    !['choose', 'signIn', 'waiting', 'noName'].includes(current.kind)
  )
    announce = title;
  return (
    <Modal
      open
      size="preferences"
      focusTitle
      finalFocus={finalFocus}
      title={title}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      actions={actions}
    >
      <div className="gap-space-4 pb-space-1 grid min-w-0">
        {body}
        <p role="status" aria-live="polite" className="sr-only">
          {announce ?? ''}
        </p>
      </div>
    </Modal>
  );
}
