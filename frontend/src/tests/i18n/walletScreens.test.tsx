import { useContext, useEffect, type ReactElement } from 'react';
import {
  UnsavedChangesContext,
  UnsavedChangesProvider,
} from '@/components/providers/UnsavedChangesProvider';
import { NotDRepErrorModal } from '@/components/organisms/NotDRepErrorModal';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';
import { UserLoginModal } from '@/components/organisms/UserLoginModal';
import { WalletSessionNotice } from '@/components/organisms/WalletSessionNotice';
import { SessionEndedNotice } from '@/components/organisms/SessionEndedNotice';
import { DelegationConfirmation } from '@/components/organisms/DelegationConfirmation';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import GovToolUserNameModal from '@/components/organisms/GovtoolUserNameModal';
import SaveJwtModal from '@/components/molecules/SaveJwtTokenModal';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import type { WalletAuthOutcome } from '../../../types/auth';
import type { TransactionOutcome } from '../../../types/transactionOutcome';

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  save: vi.fn(),
  oauth: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    connectWallet: mocks.connect,
    wallet: {},
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addErrorAlert: vi.fn(),
    addWarningAlert: vi.fn(),
  }),
}));
vi.mock('@/services/requests/postUsernameToGovTool', () => ({
  postUsernameToGovTool: mocks.save,
}));
vi.mock('@/hooks/useOAuth', () => ({
  useOAuth: () => ({ createOAuth: mocks.oauth }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({ currentDelegation: null }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({
    dRep: {
      metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
    },
  }),
}));
vi.mock('@/services/requests/getEpochParams', () => ({
  default: async () => ({ key_deposit: '2000000' }),
}));

const catalogs = { en, de, sw, vi: viMessages, ja, zh };
const noop = () => {};
beforeEach(() => {
  vi.resetAllMocks();
  window.cardano = {};
});
function englishText(value: object): string[] {
  return Object.values(value).flatMap((v) =>
    typeof v === 'string' ? [v] : englishText(v),
  );
}
const english = englishText({
  walletSignIn: en.walletSignIn,
  cardanoSigner: en.cardanoSigner,
  govToolSteps: en.govToolSteps,
  walletSession: en.walletSession,
  ownership: en.ownership,
  delegationReview: en.delegationReview,
  transactionResult: en.transactionResult,
  delegationResult: en.delegationResult,
  sessionEnded: en.sessionEnded,
  unsavedChanges: en.unsavedChanges,
}).filter(
  (value) =>
    !value.includes('{') &&
    !['CardanoSigner', 'Mainnet', 'Preview', 'DRep ID'].includes(value),
);

function DirtyEditor({ work }: { work: 'note' | 'profile' }) {
  const registry = useContext(UnsavedChangesContext)!;
  useEffect(
    () =>
      registry.register({
        blocks: () => true,
        work: () => work,
        markSaved: noop,
      }),
    [registry, work],
  );
  return (
    <button onClick={() => registry.requestHandoff(noop, '/en/learn')}>
      fixture_leave
    </button>
  );
}

describe.each(Object.entries(catalogs))(
  '%s rendered wallet screens',
  (locale, catalog) => {
    function mount(ui: ReactElement) {
      return render(
        <QueryClientProvider
          client={
            new QueryClient({
              defaultOptions: { queries: { retry: false, gcTime: 0 } },
            })
          }
        >
          <NextIntlClientProvider
            locale={locale}
            messages={catalog}
            timeZone="UTC"
          >
            {ui}
          </NextIntlClientProvider>
        </QueryClientProvider>,
      );
    }
    function noEnglish() {
      if (locale === 'en') return;
      const text = document.body.textContent ?? '';
      for (const value of english)
        expect(text, `English copy leaked: ${value}`).not.toContain(value);
      for (const node of document.querySelectorAll(
        '[aria-label], [placeholder]',
      )) {
        for (const value of english) {
          expect(node.getAttribute('aria-label'), value).not.toBe(value);
          expect(node.getAttribute('placeholder'), value).not.toBe(value);
        }
      }
    }
    test('sign-in and CardanoSigner offer localized controls, safety text and labels', async () => {
      mount(<UserLoginModal />);
      expect(
        await screen.findByText(catalog.walletSignIn.noWalletTitle),
      ).toBeVisible();
      noEnglish();
      fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
      expect(
        await screen.findByLabelText(catalog.cardanoSigner.address),
      ).toBeVisible();
      expect(screen.getByText(catalog.cardanoSigner.badge)).toBeVisible();
      noEnglish();
    });
    test.each<WalletAuthOutcome>([
      { kind: 'declined', step: 'connecting' },
      { kind: 'declined', step: 'signing' },
      { kind: 'failed' },
      { kind: 'verification_failed' },
      { kind: 'wrong_network', walletNetwork: 0, expectedNetwork: 1 },
    ])('wallet recovery %j has translated content', async (outcome) => {
      window.cardano = {
        eternl: {
          name: 'Eternl',
          icon: 'data:image/png;base64,AA==',
          supportedExtensions: [{ cip: 95 }],
        },
      } as unknown as typeof window.cardano;
      mocks.connect.mockResolvedValue({ success: false, outcome });
      mount(<UserLoginModal />);
      fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
      expect(
        await screen.findByRole('button', { name: catalog.walletSignIn.retry }),
      ).toBeVisible();
      noEnglish();
    });
    test('ended-session and changed-account notices preserve the address', () => {
      const first = mount(
        <SessionEndedNotice onSignIn={noop} onDismiss={noop} />,
      );
      expect(screen.getByRole('dialog')).toHaveAccessibleName(
        catalog.sessionEnded.title,
      );
      noEnglish();
      first.unmount();
      mount(
        <WalletSessionNotice
          change={{
            reason: 'account_changed',
            stakeAddress: 'stake1unchanged',
          }}
          onSignIn={noop}
          onDismiss={noop}
        />,
      );
      expect(screen.getByText(/stake1unchanged/)).toBeVisible();
      noEnglish();
    });
    test('unregistered DRep recovery is localized', () => {
      mount(<NotDRepErrorModal onConfirm={noop} onCancel={noop} />);
      expect(screen.getByRole('dialog')).toHaveAccessibleName(
        catalog.ownership.notRegistered.title,
      );
      noEnglish();
    });
    test.each(['note', 'profile'] as const)(
      'unsaved %s confirmation is localized',
      async (work) => {
        mount(
          <UnsavedChangesProvider>
            <DirtyEditor work={work} />
          </UnsavedChangesProvider>,
        );
        fireEvent.click(screen.getByText('fixture_leave'));
        expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(
          catalog.unsavedChanges.title,
        );
        expect(
          screen.getByRole('button', {
            name: catalog.unsavedChanges.keepEditing,
          }),
        ).toBeVisible();
        noEnglish();
      },
    );
    test('GovTool validation and service failures remain localized', async () => {
      mocks.save.mockRejectedValue(new Error('unavailable'));
      const first = mount(
        <GovToolUserNameModal hideCloseButton={false} onClose={noop} />,
      );
      fireEvent.change(
        screen.getByLabelText(catalog.govToolSteps.usernameLabel),
        { target: { value: '!invalid' } },
      );
      expect(
        screen.getByText(catalog.govToolSteps.usernameInvalid),
      ).toBeVisible();
      noEnglish();
      fireEvent.change(
        screen.getByLabelText(catalog.govToolSteps.usernameLabel),
        { target: { value: 'ada' } },
      );
      await act(async () =>
        fireEvent.click(
          screen.getByRole('button', {
            name: catalog.govToolSteps.saveUsername,
          }),
        ),
      );
      expect(
        await screen.findByText(catalog.govToolSteps.usernameFailedTitle),
      ).toBeVisible();
      noEnglish();
      first.unmount();
      mocks.oauth.mockRejectedValue(new Error('unavailable'));
      mount(
        <SaveJwtModal
          jwt="fixture"
          stakeKeyBech32="stake1unchanged"
          onClose={noop}
        />,
      );
      await act(async () =>
        fireEvent.click(
          screen.getByRole('button', { name: catalog.govToolSteps.keepSignin }),
        ),
      );
      expect(
        await screen.findByText(catalog.govToolSteps.signinFailedTitle),
      ).toBeVisible();
      noEnglish();
    });
    test.each([
      'visitor',
      'not-owner',
      'owner-unclaimed',
      'owner-claimed',
      'checking',
      'unavailable',
    ] as const)('ownership state %s is localized', (state) => {
      mount(
        <OwnershipBand
          state={state}
          address="stake1unchanged"
          drepId="drep1unchanged"
          onSignIn={noop}
          onRetry={noop}
        />,
      );
      noEnglish();
    });
    test('delegation review preserves the DRep ID and explains the deposit and fee', async () => {
      mount(
        <DelegationConfirmation
          targetId="drep1unchanged"
          stakeKey="stakehex"
          stakeAddress="stake1unchanged"
          isRetired={false}
          registrationRequired
          autoSign
          onContinue={noop}
          onCancel={noop}
        />,
      );
      await waitFor(() =>
        expect(
          screen.getByRole('button', {
            name: catalog.delegationReview.continue,
          }),
        ).toBeEnabled(),
      );
      expect(screen.getByText('drep1unchanged')).toBeVisible();
      expect(screen.getByText(catalog.delegationReview.badge)).toBeVisible();
      noEnglish();
    });
    test.each<TransactionOutcome>([
      { status: 'declined' },
      { status: 'failed', reason: '' },
      { status: 'rejected', reason: '' },
      { status: 'submitted', hash: 'abc123' },
      { status: 'confirmed', hash: 'abc123' },
      { status: 'timedOut', hash: 'abc123' },
    ])('delegation result %j is localized', (outcome) => {
      mount(
        <DelegationResult
          outcome={outcome}
          targetId="drep1unchanged"
          targetName="Ada Lovelace"
          currentName={null}
          onClose={noop}
          onRetry={noop}
          onCheckAgain={noop}
        />,
      );
      expect(screen.getByRole('dialog')).toBeVisible();
      noEnglish();
    });
  },
);
