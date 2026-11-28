'use client';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';
import type { AuthResult } from '../../types/auth';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useEffectEvent,
  ReactNode,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { useAuth } from './authContext';
import { AuthMethod } from '../../types/auth';
import type { MeshTxBuilder } from '@meshsdk/transaction';
import {
  drepDeregistrationCertificate,
  drepUpdateCertificate,
  drepVote,
  GovernanceCertificate,
  GovernanceTxParts,
  GovernanceVote,
  stakeRegistrationCertificate,
  voteDelegationCertificate,
} from '@/lib/cardano/governance';
import { toKeyHashHex } from '@/lib/cardano/address';
import {
  TxnTypes,
  useTransactionHandler,
  TxnModalState,
  TransactionHandler,
  RequiredSigningKey,
} from '@/hooks/useTransactionHandler';
import { CardanoApiWallet, Protocol } from '@/models/wallet';
import {
  compareDRepIDs,
  DREP_ID_CLAIM_LS_KEY,
  dRepPhraseProcessor,
  fromBech32ToHex,
  getItemFromLocalStorage,
  removeItemFromLocalStorage,
  setEpochParams,
  setItemToLocalStorage,
} from '@/lib';
import { generateAnchor } from '@/lib/generateAnchor';
import getEpochParams from '@/services/requests/getEpochParams';
import getFirstEpoch from '@/services/requests/getFIrstEpoch';
import { getItemFromIndexedDB } from '@/lib/indexedDb';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { SignedInNotice } from '@/components/organisms/SignedInNotice';
import { NotDRepErrorModal } from '@/components/organisms/NotDRepErrorModal';
import { WalletSessionNotice } from '@/components/organisms/WalletSessionNotice';
import { SessionEndedNotice } from '@/components/organisms/SessionEndedNotice';
import { UserLoginModal } from '@/components/organisms/UserLoginModal';
import {
  ActionModal,
  ActionModalProps,
} from '@/components/organisms/ActionModal';
import GovToolUserNameModal from '@/components/organisms/GovtoolUserNameModal';
import CardanoTxModal from '@/components/atoms/TxnModal';
import { DelegationConfirmation } from '@/components/organisms/DelegationConfirmation';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import { transactionReason } from '@/lib/transactionOutcome';
import { TRANSACTION_CANCELLED } from '@/lib/transactionReview';
import type { SubmissionOutcome } from '../../types/transactionOutcome';
import type { DelegationResultProps } from '../../types/transactionOutcome';
import { DelegationSigning } from '@/components/organisms/DelegationSigning';
import type {
  DelegationConfirmationProps,
  TransactionReview,
} from '../../types/transactionReview';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { getDRepRegStatus } from '@/services/requests/getDRepRegStatus';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
import { blake2bHex } from 'blakejs';
import { usePathname } from 'next/navigation';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';
import { ClaimedProfile, SingleDRep } from '../../types/api';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import SaveJwtModal from '@/components/molecules/SaveJwtTokenModal';
import { ExternalOAuthMetadata, OAuthProviderType } from '@/models/oauth';
import { useOAuth } from '@/hooks/useOAuth';

function walletFromAccount(accountInfo): WalletState {
  return {
    address: accountInfo.address,
    addressBech32: accountInfo.addressBech32,
    stakeKey: accountInfo.stakeKey || null,
    stakeKeyBech32: accountInfo.stakeKeyBech32 || null,
    isConnected: true,
    balance: accountInfo.balance || null,
    isDRep: accountInfo.dRepInfo?.isDRep || false,
    dRepId: accountInfo.dRepInfo?.dRepId || null,
    dRepIdBech32: accountInfo.dRepInfo?.dRepIdBech32 || null,
    dRepKeyHash: accountInfo.dRepInfo?.dRepKeyHash || null,
    dRepDelegatedTo: accountInfo.dRepInfo?.delegatedTo || null,
    dRepDelegatedToVotingPower: accountInfo.dRepInfo?.votingPower || null,
    isConnecting: false,
    error: null,
    registeredStakeKeysListState: accountInfo.registeredStakeKeysListState,
    walletBeingConnected: null,
  };
}

export type StepStatus = 'success' | 'active' | 'pending' | 'update';

type ClaimOption = 'yes' | 'no';

interface WalletState {
  address: string | null;
  addressBech32: string | null;
  stakeKey: string | null;
  stakeKeyBech32: string | null;
  registeredStakeKeysListState: string[] | null;
  isConnected: boolean;
  balance: string | null;
  isDRep: boolean;
  dRepId: string | null;
  /** DRep key hash, hex. */
  dRepKeyHash: string | null;
  dRepIdBech32: string | null;
  dRepDelegatedTo?: string | null;
  dRepDelegatedToVotingPower?: string | null;
  walletBeingConnected?: string | null;
  isConnecting: boolean;
  error: string | null;
}

interface UserInfo {
  signatureData: Partial<{
    currentSignatureId: string;
  }>; //TODO: define the type
  dRepProfilesClaimed: ClaimedProfile[] | null;
  drepMetadata: {
    jsonLd: any; //TODO: define the type
    jsonLdHash: string;
  }; //TODO: define the type
  dRepClaimInfo: Partial<{
    dRepIDToClaimBech32: string;
    dRepEntityToClaim: SingleDRep | null;
    isCurrentlyClaiming: ClaimOption;
    isCurrentOwnerOfDRepToClaim: boolean;
    isDRepTobeClaimedRegistered: boolean;
    isFetchingMetadataForClaim: boolean;
    hasLoadedClaimMetadata: boolean;
    metadataLoadFailed: boolean;
    dRepToBeClaimedJsonLd: any;
    dRepToBeClaimedJsonLdHash: string;
  }>;
  dRepClaimProgress: Partial<{
    [ProfileWorkflowStepKey.PROFILE]: StepStatus;
    [ProfileWorkflowStepKey.REVIEW]: StepStatus;
    [ProfileWorkflowStepKey.SIGNATURES]: StepStatus;
    [ProfileWorkflowStepKey.SOCIALS]: StepStatus;
    currentRegistrationStep: number;
  }>;
  externalLogins: Partial<{
    [OAuthProviderType.GOVTOOLS]: {
      jwt: string;
      expiresAt: Date;
      metadata: ExternalOAuthMetadata[OAuthProviderType.GOVTOOLS];
    };
  }>;
}

interface WalletContextType {
  wallet: WalletState;
  user: UserInfo;
  setUserInfo: (userInfo: Partial<UserInfo>) => void;
  currentLocale: string | null;
  setCurrentLocale: (locale: string) => void;
  latestEpoch?: number;
  firstEpoch?: number;
  walletApi?: CardanoApiWallet;
  activeWallet: AuthMethod | null;
  connectWallet: (method: string, params?: any) => Promise<AuthResult>;
  signMessage: (
    message: string,
    signingKey?: string,
    disableDownloadOption?: boolean,
    disableSignatureOption?: boolean,
    requiredSigningKeys?: RequiredSigningKey[],
  ) => Promise<any>;
  loginSignTransaction: (
    drepToVerify?: string,
    requiredSigningKeys?: RequiredSigningKey[],
  ) => Promise<any>;
  loginHardwareWalletTransaction: (options?: {
    disableSigning?: boolean;
    disableDownload?: boolean;
    autoLogin?: boolean;
  }) => Promise<any>;
  initTransactionBuilder: () => Promise<MeshTxBuilder>;
  /** Validates a key hash (hex) and returns it normalised. */
  buildCredentialFromBech32Key: (key: string) => Promise<string>;
  buildVote: (
    voteChoice: string,
    txHash: string,
    index: number,
    voterId: string,
    cip95MetadataURL?: string,
    cip95MetadataHash?: string,
  ) => Promise<GovernanceVote>;
  buildStakeKeyRegCert: () => Promise<GovernanceCertificate>;
  buildVoteDelegationCert: (target: string) => Promise<GovernanceCertificate>;
  buildDRepRetirementCert: (
    voterDeposit: string,
  ) => Promise<GovernanceCertificate>;
  buildDRepUpdateCert: (
    drepToUpdate: string,
    cip95MetadataURL?: string,
    cip95MetadataHash?: string,
  ) => Promise<GovernanceCertificate>;
  signAndSubmitTransaction: {
    (
      type: 'delegationTxn',
      certBuilder: GovernanceTxParts,
      options: {
        review: TransactionReview;
        disableSigning?: boolean;
        disableDownload?: boolean;
        deriveUtxosFrom?: string;
      },
    ): Promise<SubmissionOutcome>;
    // Unreviewed legacy flows return provider-specific signing values.
    (
      type: TxnTypes,
      certBuilder?: GovernanceTxParts,
      options?: {
        review?: TransactionReview;
        disableSigning?: boolean;
        disableDownload?: boolean;
        deriveUtxosFrom?: string;
      },
    ): Promise<any>;
  };
  handleRefreshUserJsonLd: () => Promise<void>;
  disconnectWallet: () => Promise<void>;
}

export enum ModalType {
  DELEGATION = 'delegation',
  DELEGATION_RESULT = 'delegationResult',
  LOGIN = 'login',
  USERNAME = 'username',
  DREP_ERROR = 'drepError',
  ACTION = 'action',
  TRANSACTION = 'transaction',
  SAVE_JWT = 'saveJwt',
}

export type ModalProps = {
  [ModalType.DELEGATION]: DelegationConfirmationProps;
  [ModalType.DELEGATION_RESULT]: DelegationResultProps;
  [ModalType.LOGIN]: {
    hideCloseButton?: boolean;
  };
  [ModalType.USERNAME]: {
    hideCloseButton?: boolean;
  };
  [ModalType.DREP_ERROR]: {
    //no props
  };
  [ModalType.ACTION]: ActionModalProps;
  [ModalType.TRANSACTION]: TxnModalState;
  [ModalType.SAVE_JWT]: {
    jwt: string;
    refreshToken?: string;
    stakeKeyBech32: string;
    expiresAt?: Date;
    metadata?: ExternalOAuthMetadata[OAuthProviderType.GOVTOOLS];
    hideCloseButton?: boolean;
  };
};

interface ModalContextState {
  delegationConfirmation: DelegationConfirmationProps | null;
  delegationResult: DelegationResultProps | null;
  loginModal: {
    isOpen: boolean;
    hideCloseButton: boolean;
  };

  usernameModal: {
    isOpen: boolean;
    hideCloseButton: boolean;
  };

  drepErrorModal: {
    isOpen: boolean;
  };

  actionModal: {
    isOpen: boolean;
    props: ActionModalProps | null;
  };

  saveJwtModal: {
    isOpen: boolean;
    jwt: string | null;
    refreshToken?: string | null;
    stakeKeyBech32: string | null;
    expiresAt?: Date;
    metadata?: ExternalOAuthMetadata[OAuthProviderType.GOVTOOLS] | null;
    hideCloseButton: boolean;
  };

  txnModal: Partial<TransactionHandler>;
}

interface ModalContextActions {
  openModal: <T extends ModalType>(type: T, props?: ModalProps[T]) => void;
  closeModal: (type: ModalType) => void;
  updateTxnModalState: (options: Partial<TransactionHandler>) => void;
  setTxnLoading: (isLoading: boolean) => void;
}

interface ModalContextType extends ModalContextState, ModalContextActions {}

const defaultModalState: ModalContextState = {
  delegationConfirmation: null,
  delegationResult: null,
  loginModal: {
    isOpen: false,
    hideCloseButton: false,
  },
  usernameModal: {
    isOpen: false,
    hideCloseButton: true,
  },
  drepErrorModal: {
    isOpen: false,
  },
  actionModal: {
    isOpen: false,
    props: null,
  },
  txnModal: {
    isLoading: false,
    txnModalState: {
      isOpen: false,
      pendingTx: null,
      resolve: null,
      reject: null,
      isPrepping: false,
      currentWalletApi: null,
      fileToDownload: null,
      error: null,
      txHash: null,
      type: null,
    },
    userActionState: {
      disableDownload: false,
      disableSigning: false,
    },
  },
  saveJwtModal: {
    isOpen: false,
    jwt: null,
    refreshToken: null,
    stakeKeyBech32: null,
    expiresAt: undefined,
    metadata: null,
    hideCloseButton: false,
  },
};

type GlobalContextType = ModalContextType & WalletContextType;
interface GlobalProviderProps {
  children: ReactNode;
}

const GlobalContext = createContext<GlobalContextType | undefined>(undefined);

const INITIAL_USER = {
  dRepClaimInfo: {
    dRepIDToClaimBech32: null,
    isCurrentlyClaiming: 'no',
    isCurrentOwnerOfDRepToClaim: false,
    isDRepTobeClaimedRegistered: false,
    dRepToBeClaimedJsonLd: null,
    isFetchingMetadataForClaim: false,
    dRepToBeClaimedJsonLdHash: null,
  },
  drepMetadata: {
    jsonLd: null,
    jsonLdHash: null,
  },
  signatureData: {
    currentSignatureId: null,
  },
  dRepProfilesClaimed: [],
  dRepClaimProgress: {
    currentRegistrationStep: 0,
    [ProfileWorkflowStepKey.PROFILE]: 'pending',
    [ProfileWorkflowStepKey.SIGNATURES]: 'pending',
    [ProfileWorkflowStepKey.SOCIALS]: 'pending',
    [ProfileWorkflowStepKey.REVIEW]: 'pending',
  },
  externalLogins: {
    [OAuthProviderType.GOVTOOLS]: {
      jwt: null,
      expiresAt: undefined,
      metadata: null,
    },
  },
} as UserInfo;

export const GlobalProvider: React.FC<GlobalProviderProps> = ({ children }) => {
  const { accountInfo, returnFocus } = useAuth();
  const [signedInAddress, setSignedInAddress] = useState<string | null>(null);
  const stakeAddress = accountInfo?.stakeKeyBech32;
  useEffect(() => {
    if (!signedInAddress || signedInAddress !== stakeAddress) return;
    const frame = requestAnimationFrame(() =>
      (
        returnFocus() ??
        document.querySelector<HTMLElement>('[data-wallet-trigger]')
      )?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [signedInAddress, stakeAddress, returnFocus]);
  return (
    <AccountGlobalProvider
      signedInAddress={signedInAddress}
      setSignedInAddress={setSignedInAddress}
      key={accountInfo?.stakeKeyBech32 ?? 'signed-out'}
    >
      {children}
    </AccountGlobalProvider>
  );
};

const AccountGlobalProvider: React.FC<
  GlobalProviderProps & {
    signedInAddress: string | null;
    setSignedInAddress: React.Dispatch<React.SetStateAction<string | null>>;
  }
> = ({ children, signedInAddress, setSignedInAddress }) => {
  const draftKey = useAccountDraftKey();
  const pathname = usePathname();
  // Captured at mount so this account's tree never writes into the next owner's draft.
  const profileDraftKey = draftKey('profile-context');
  const [user, setUser] = useState<UserInfo>(() => {
    const defaults = INITIAL_USER;
    const key = profileDraftKey;
    try {
      const saved = key ? localStorage.getItem(key) : null;
      return saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
    } catch {
      return defaults;
    }
  });
  useEffect(() => {
    const key = profileDraftKey;
    if (!key) return;
    const { dRepClaimInfo, drepMetadata, dRepClaimProgress } = user;
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ dRepClaimInfo, drepMetadata, dRepClaimProgress }),
      );
    } catch {
      /* Editing remains available when device storage is unavailable. */
    }
  }, [user, profileDraftKey]);
  const drepIdBeingClaimedRef = useRef<string | null>(null);
  const initializedUpdateTarget = useRef<string | null>(null);
  const claimLoadGeneration = useRef(0);
  const mountedAccount = useRef(true);
  useEffect(() => {
    const generation = claimLoadGeneration;
    mountedAccount.current = true;
    return () => {
      mountedAccount.current = false;
      generation.current++;
      initializedUpdateTarget.current = null;
    };
  }, []);
  //for fns that nned quick access to the wallet state
  const walletRef = useRef<WalletState>({
    address: null,
    addressBech32: null,
    stakeKey: null,
    stakeKeyBech32: null,
    isConnected: false,
    balance: null,
    isDRep: false,
    dRepId: null,
    dRepKeyHash: null,
    dRepIdBech32: null,
    dRepDelegatedTo: null,
    dRepDelegatedToVotingPower: null,
    registeredStakeKeysListState: null,
    isConnecting: false,
    error: null,
  });
  const [wallet, setWallet] = useState<WalletState>({
    address: null,
    addressBech32: null,
    stakeKey: null,
    stakeKeyBech32: null,
    isConnected: false,
    balance: null,
    isDRep: false,
    dRepId: null,
    registeredStakeKeysListState: null,
    dRepIdBech32: null,
    dRepKeyHash: null,
    dRepDelegatedTo: null,
    dRepDelegatedToVotingPower: null,
    isConnecting: false,
    error: null,
  });
  const { claimedProfiles, isClaimedProfilesLoading } =
    useGetVoterClaimedProfilesQuery(wallet.dRepIdBech32);
  const [currentLocale, setCurrentLocale] = useState<string | null>('en');
  const [latestEpoch, setLatestEpoch] = useState<number | undefined>(undefined);
  const [firstEpoch, setFirstEpoch] = useState<number | undefined>(undefined);
  const [modalState, setModalState] =
    useState<ModalContextState>(defaultModalState);

  const {
    accountInfo,
    isAuthenticated,
    isAuthenticating,
    authError,
    logout,
    authenticate,
    activeProvider,
    walletApi,
    walletBeingConnected,
    sessionChange,
    dismissSessionChange,
    returnFocus,
    sessionEnded,
    dismissSessionEnded,
    requestSignIn,
    signInRequested,
    cancelSignIn,
  } = useAuth();

  const { oAuthProviders } = useOAuth(wallet.stakeKeyBech32);

  const updateTxnModalState = useCallback(
    (options: Partial<TransactionHandler>) => {
      setModalState((prev) => ({
        ...prev,
        txnModal: {
          ...prev.txnModal,
          ...options,
        },
      }));
    },
    [],
  );

  const { handleTransaction } = useTransactionHandler({
    walletState: {
      usedAddress: accountInfo?.addressBech32,
      changeAddress: accountInfo?.addressBech32,
      balance: Number(accountInfo?.balance),
    },
    updateTxnModalState,
  });

  // Mirror the auth state into the wallet during render (no extra effect pass).
  const authSnapshot = [
    isAuthenticated,
    accountInfo,
    isAuthenticating,
    authError,
    walletBeingConnected,
  ];
  const [syncedAuth, setSyncedAuth] = useState<unknown[] | null>(null);
  const isWalletAuthenticated =
    isAuthenticated && !isAuthenticating && !!accountInfo;
  if (
    !syncedAuth ||
    authSnapshot.some((value, index) => !Object.is(value, syncedAuth[index]))
  ) {
    setSyncedAuth(authSnapshot);
    if (isWalletAuthenticated) {
      setWallet(walletFromAccount(accountInfo));
    } else {
      setWallet((prevWallet) => ({
        ...walletFromAccount({}),
        isConnecting: isAuthenticating,
        isConnected: isAuthenticated,
        walletBeingConnected,
      }));
    }
  }
  // Functions that need the latest connected wallet read it from this ref.
  useEffect(() => {
    walletRef.current = wallet;
  }, [wallet, isWalletAuthenticated]);

  useEffect(() => {
    const getLatestEpoch = async () => {
      const [protocolResult, firstEpochResult] = await Promise.allSettled([
        getEpochParams(),
        getFirstEpoch(),
      ]);

      if (protocolResult.status === 'fulfilled') {
        setLatestEpoch(protocolResult.value.epoch);
      } else {
        console.error('Failed to fetch epoch params:', protocolResult.reason);
      }

      if (firstEpochResult.status === 'fulfilled') {
        setFirstEpoch(firstEpochResult.value.no);
      } else {
        console.error('Failed to fetch first epoch:', firstEpochResult.reason);
      }
    };
    getLatestEpoch();
  }, []);

  const [syncedClaimedProfiles, setSyncedClaimedProfiles] = useState(null);
  if (
    claimedProfiles &&
    !isClaimedProfilesLoading &&
    claimedProfiles !== syncedClaimedProfiles
  ) {
    setSyncedClaimedProfiles(claimedProfiles);
    setUser((prevUser) => ({
      ...prevUser,
      dRepProfilesClaimed: claimedProfiles,
    }));
  }

  useEffect(() => {
    if (oAuthProviders && oAuthProviders.length > 0) {
      oAuthProviders.forEach((provider) => {
        switch (provider.provider) {
          case OAuthProviderType.GOVTOOLS:
            if (provider.accessToken) {
              setUser((prevUser) => ({
                ...prevUser,
                externalLogins: {
                  ...prevUser.externalLogins,
                  [OAuthProviderType.GOVTOOLS]: {
                    jwt: provider.accessToken,
                    expiresAt: provider.expiresAt,
                    metadata: provider.metadata,
                  },
                },
              }));
            }
            break;
          default:
            break;
        }
      });
    }
  }, [oAuthProviders]);

  /**
   * Connect wallet using a specific method
   * @param method Authentication method
   * @param params Optional parameters for the method
   * @returns Success status
   */
  const connectWallet = async (
    method: string,
    params?: any,
  ): Promise<AuthResult> => {
    try {
      const result = await authenticate(method, params);
      if (result.success)
        setSignedInAddress(result.accountInfo?.stakeKeyBech32 ?? null);
      return result;
    } catch (error) {
      console.error('Error connecting wallet:', error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : typeof error === 'object'
              ? JSON.stringify(error)
              : String(error),
      };
    }
  };

  const handleRefreshUserJsonLd = async () => {
    const locallySavedJsonld = await getItemFromIndexedDB(
      draftKey('metadataJsonLd'),
    );
    const locallySavedHash = await getItemFromIndexedDB(
      draftKey('metadataJsonHash'),
    );
    if (locallySavedHash) {
      setUser((prevUser) => ({
        ...prevUser,
        drepMetadata: {
          ...prevUser.drepMetadata,
          jsonLdHash: locallySavedHash,
        },
      }));
    }
    if (locallySavedJsonld) {
      setUser((prevUser) => ({
        ...prevUser,
        drepMetadata: {
          ...prevUser.drepMetadata,
          jsonLd: locallySavedJsonld,
        },
      }));
    }
  };

  const signMessage = async (
    message: string,
    signingKey?: string,
    disableDownloadOption: boolean = false,
    disableSignatureOption: boolean = false,
    requiredSigningKeys?: RequiredSigningKey[],
  ) => {
    try {
      const res = handleTransaction(
        walletApi,
        'loginViaMessageSigning',
        {
          signingKey: signingKey ? signingKey : wallet.stakeKey,
          requiredSigningKeys,
        },
        {
          objectToSign: 'message',
          message,
          disableDownload: disableDownloadOption,
          disableSigning: disableSignatureOption,
        },
      );
      return res;
    } catch (e) {
      console.error(e);
      throw e;
    }
  };

  const loginSignTransaction = async (
    drepToVerify?: string,
    requiredSigningKeys?: RequiredSigningKey[],
  ) => {
    try {
      return await signMessage(
        `Verify DRep ${drepToVerify || wallet.dRepIdBech32}`,
        wallet.dRepId,
        activeProvider === AuthMethod.HOT_WALLET,
        activeProvider === AuthMethod.CARDANO_SIGNER,
        requiredSigningKeys,
      );
    } catch (e) {
      console.error(e);
      throw e;
    }
  };

  const initTransactionBuilder = async () => {
    let protocolParams = getItemFromLocalStorage('protocolParams') as Protocol;

    if (!protocolParams) {
      protocolParams = await setEpochParams();
    }

    // Loaded on demand: Mesh's builder and Cardano core are several MB.
    const { createMeshTxBuilder } = await import('@/lib/cardano/transaction');
    return createMeshTxBuilder(protocolParams);
  };

  const getAddressToDeriveUtxosFrom = () => {
    switch (true) {
      //claiming own drep via login file
      case user.dRepClaimInfo.isCurrentOwnerOfDRepToClaim &&
        activeProvider !== AuthMethod.HOT_WALLET:
        return wallet.addressBech32;
      //assumed to claim drep via hot wallet or login file
      case !user.dRepClaimInfo.isCurrentOwnerOfDRepToClaim &&
        activeProvider === AuthMethod.HOT_WALLET:
      case !user.dRepClaimInfo.isCurrentOwnerOfDRepToClaim &&
        activeProvider === AuthMethod.CARDANO_SIGNER:
        return user.dRepClaimInfo.dRepEntityToClaim?.reg_address;
      default:
        //use address from state
        return null;
    }
  };

  const loginHardwareWalletTransaction = async (
    options: {
      disableSigning?: boolean;
      disableDownload?: boolean;
      autoLogin?: boolean;
    } = { autoLogin: true },
  ) => {
    if (!walletApi && activeProvider === AuthMethod.HOT_WALLET)
      throw new Error('Wallet not connected');

    try {
      const txBuilder = await initTransactionBuilder();
      const result = await handleTransaction(
        walletApi,
        'loginViaExpiredTxnSigning',
        { txBuilder },
        {
          ...options,
          deriveUtxosFrom: getAddressToDeriveUtxosFrom(),
        },
      );
      return result;
    } catch (error) {
      console.error('Hardware wallet transaction error:', error);
      throw error;
    }
  };

  const buildCredentialFromBech32Key = useCallback(async (key: string) => {
    try {
      return toKeyHashHex(key);
    } catch (e) {
      console.error(e);
      throw e;
    }
  }, []);

  const buildVote = useCallback(
    async (
      voteChoice: string,
      txHash: string,
      index: number,
      voterId: string, //in bech32
      cip95MetadataURL?: string,
      cip95MetadataHash?: string,
    ): Promise<GovernanceVote> => {
      try {
        // Get wallet's DRep credential
        const dRepId = fromBech32ToHex(voterId);
        const dRepKeyHashHex = await buildCredentialFromBech32Key(dRepId);
        return drepVote({
          drepKeyHashHex: dRepKeyHashHex,
          govActionTxHash: txHash,
          govActionIndex: index,
          choice: voteChoice,
          anchor:
            cip95MetadataURL && cip95MetadataHash
              ? generateAnchor(cip95MetadataURL, cip95MetadataHash)
              : undefined,
        });
      } catch (e) {
        console.error(e);
        throw e;
      }
    },
    [],
  );

  const buildStakeKeyRegCert =
    useCallback(async (): Promise<GovernanceCertificate> => {
      try {
        if (!wallet.stakeKey) {
          throw new Error('No stake key selected');
        }
        // The key deposit comes from the protocol parameters the transaction
        // is built with, as the ledger requires.
        return stakeRegistrationCertificate(wallet.stakeKey);
      } catch (e) {
        console.error(e);
        throw e;
      }
    }, [wallet.stakeKey]);

  const buildVoteDelegationCert = useCallback(
    async (target: string): Promise<GovernanceCertificate> => {
      try {
        if (!wallet.stakeKey) {
          throw new Error('No stake key selected');
        }
        return voteDelegationCertificate(wallet.stakeKey, target);
      } catch (e) {
        console.error(e);
        throw e;
      }
    },
    [wallet.stakeKey],
  );

  const buildDRepRetirementCert = useCallback(
    async (voterDeposit: string): Promise<GovernanceCertificate> => {
      try {
        // Get wallet's DRep key
        return drepDeregistrationCertificate(wallet.dRepId, voterDeposit);
      } catch (e) {
        console.error(e);
        throw e;
      }
    },
    [wallet.dRepId],
  );

  const buildDRepUpdateCert = async (
    drepToUpdate: string,
    cip95MetadataURL?: string,
    cip95MetadataHash?: string,
  ): Promise<GovernanceCertificate> => {
    try {
      return drepUpdateCertificate(
        dRepPhraseProcessor(drepToUpdate),
        cip95MetadataURL && cip95MetadataHash
          ? generateAnchor(cip95MetadataURL, cip95MetadataHash)
          : undefined,
      );
    } catch (e) {
      console.error(e);
      throw e;
    }
  };

  const signAndSubmitTransaction = async (
    type: TxnTypes,
    certBuilder?: GovernanceTxParts,
    options?: {
      disableSigning?: boolean;
      disableDownload?: boolean;
      deriveUtxosFrom?: string;
      review?: TransactionReview;
    },
  ) => {
    try {
      if (!walletApi && activeProvider === AuthMethod.HOT_WALLET) {
        throw new Error('Wallet not connected');
      }
      const txBuilder = await initTransactionBuilder();
      const result = await handleTransaction(
        activeProvider === AuthMethod.HOT_WALLET ? walletApi : null,
        type,
        { txBuilder, certBuilder },
        options,
      );
      return result;
    } catch (error) {
      if (
        type === 'delegationTxn' &&
        options?.review &&
        !(error instanceof Error && error.message === TRANSACTION_CANCELLED)
      ) {
        return {
          status: 'failed',
          reason: transactionReason(error),
        } satisfies SubmissionOutcome;
      }
      console.error('Transaction creation/submission error:', error);
      throw error;
    }
  };

  const disconnectWallet = async (): Promise<void> => {
    await logout();
    const nullWalletState: WalletState = {
      address: null,
      addressBech32: null,
      stakeKey: null,
      stakeKeyBech32: null,
      isConnected: false,
      balance: null,
      isDRep: false,
      dRepId: null,
      dRepKeyHash: null,
      dRepIdBech32: null,
      dRepDelegatedTo: null,
      dRepDelegatedToVotingPower: null,
      isConnecting: false,
      error: null,
      registeredStakeKeysListState: null,
    };
    setWallet(nullWalletState);
    walletRef.current = nullWalletState;
  };

  const handleFetchDRepMetadata = async (
    dRepBech32: string,
  ): Promise<{
    jsonLd: any;
    jsonLdHash: string;
  }> => {
    try {
      if (getItemFromLocalStorage(draftKey('isUpdating'))) {
        const metadata = await getItemFromIndexedDB(draftKey('metadataJsonLd'));
        const metadataHash = await getItemFromIndexedDB(
          draftKey('metadataJsonHash'),
        );
        if (!metadata && !metadataHash) {
          const fetchedMetadata = await getDRepMetadata(dRepBech32);
          const fetchedMetadataHash = blake2bHex(
            JSON.stringify(fetchedMetadata),
            undefined,
            32,
          );
          return {
            jsonLd: fetchedMetadata,
            jsonLdHash: fetchedMetadataHash,
          };
        }
        return { jsonLd: metadata, jsonLdHash: metadataHash };
      } else {
        const metadata = await getDRepMetadata(dRepBech32);
        const metadataHash = blake2bHex(
          JSON.stringify(metadata),
          undefined,
          32,
        );
        return {
          jsonLd: metadata,
          jsonLdHash: metadataHash,
        };
      }
    } catch (error) {
      console.error('Error fetching DRep metadata:', error);
      return {
        jsonLd: null,
        jsonLdHash: null,
      };
    }
  };

  const setUserInfo = async (requested: Partial<UserInfo>) => {
    const userInfo = { ...requested };
    const incoming = userInfo.dRepClaimInfo;
    const selectedId = incoming?.dRepIDToClaimBech32;
    if (
      selectedId !== undefined &&
      selectedId !== drepIdBeingClaimedRef.current
    ) {
      claimLoadGeneration.current++;
      initializedUpdateTarget.current = null;
      drepIdBeingClaimedRef.current = selectedId || null;
      userInfo.dRepClaimInfo = {
        ...INITIAL_USER.dRepClaimInfo,
        ...incoming,
        dRepEntityToClaim: null,
        dRepToBeClaimedJsonLd: null,
        dRepToBeClaimedJsonLdHash: null,
        hasLoadedClaimMetadata: false,
        metadataLoadFailed: false,
      };
      userInfo.drepMetadata = { jsonLd: null, jsonLdHash: null };
      userInfo.dRepClaimProgress = {
        ...INITIAL_USER.dRepClaimProgress,
        ...userInfo.dRepClaimProgress,
      };
    }
    if (userInfo.dRepClaimInfo?.isCurrentlyClaiming === 'yes') {
      const target = drepIdBeingClaimedRef.current;
      if (!target) return;
      const generation = ++claimLoadGeneration.current;
      const current = () =>
        mountedAccount.current &&
        generation === claimLoadGeneration.current &&
        target === drepIdBeingClaimedRef.current &&
        walletRef.current.isConnected;
      setUser((prev) => ({
        ...prev,
        ...userInfo,
        dRepClaimInfo: {
          ...prev.dRepClaimInfo,
          ...userInfo.dRepClaimInfo,
          dRepIDToClaimBech32: target,
          dRepEntityToClaim: null,
          dRepToBeClaimedJsonLd: null,
          dRepToBeClaimedJsonLdHash: null,
          isFetchingMetadataForClaim: true,
          hasLoadedClaimMetadata: false,
          metadataLoadFailed: false,
        },
      }));
      try {
        const [regData, drepData] = await Promise.all([
          getDRepRegStatus(target),
          getSingleDRepViaVoterId(target),
        ]);
        if (!current()) return;
        userInfo.dRepClaimInfo = {
          dRepIDToClaimBech32: target,
          isCurrentOwnerOfDRepToClaim: compareDRepIDs(
            target,
            walletRef.current.dRepIdBech32,
          ),
          isCurrentlyClaiming: 'yes',
          isDRepTobeClaimedRegistered: regData?.registered,
          dRepToBeClaimedJsonLd: drepData.metadata?.json_metadata || null,
          dRepEntityToClaim: drepData,
          dRepToBeClaimedJsonLdHash: drepData.metadata?.hash || null,
          isFetchingMetadataForClaim: false,
          hasLoadedClaimMetadata: true,
          metadataLoadFailed: false,
        };
      } catch {
        if (!current()) return;
        setUser((prev) => ({
          ...prev,
          dRepClaimInfo: {
            ...prev.dRepClaimInfo,
            isFetchingMetadataForClaim: false,
            hasLoadedClaimMetadata: false,
            metadataLoadFailed: true,
          },
        }));
        return;
      }
    } else if (incoming?.isCurrentlyClaiming === 'no') {
      claimLoadGeneration.current++;
      initializedUpdateTarget.current = null;
      drepIdBeingClaimedRef.current = null;
      userInfo.dRepClaimInfo = {
        ...INITIAL_USER.dRepClaimInfo,
        dRepEntityToClaim: null,
        hasLoadedClaimMetadata: false,
        metadataLoadFailed: false,
      };
      removeItemFromLocalStorage(draftKey(DREP_ID_CLAIM_LS_KEY));
    }
    const target = drepIdBeingClaimedRef.current;
    if (target && userInfo.dRepClaimInfo?.dRepIDToClaimBech32) {
      setItemToLocalStorage(draftKey(DREP_ID_CLAIM_LS_KEY), target);
    }

    setUser((prevUser) => {
      const deepMerge = (target, source) => {
        if (!source) return target;

        const result = { ...target };

        for (const key in source) {
          if (!Object.prototype.hasOwnProperty.call(source, key)) continue;

          if (
            source[key] &&
            typeof source[key] === 'object' &&
            !Array.isArray(source[key]) &&
            target[key] &&
            typeof target[key] === 'object' &&
            !Array.isArray(target[key])
          ) {
            result[key] = deepMerge(target[key], source[key]);
          } else {
            result[key] = source[key];
          }
        }

        return result;
      };

      const { dRepClaimInfo, ...other } = userInfo;
      const next = deepMerge(prevUser, other);
      return dRepClaimInfo
        ? {
            ...next,
            dRepClaimInfo: { ...prevUser.dRepClaimInfo, ...dRepClaimInfo },
          }
        : next;
    });
  };

  const initializeUpdate = useEffectEvent(() => {
    if (!wallet.isConnected) return;
    const target =
      user.dRepClaimInfo.dRepIDToClaimBech32 ||
      (getItemFromLocalStorage(draftKey(DREP_ID_CLAIM_LS_KEY)) as string) ||
      wallet.dRepIdBech32;
    if (!target || initializedUpdateTarget.current === target) return;
    void setUserInfo({
      dRepClaimInfo: {
        dRepIDToClaimBech32: target,
        isCurrentlyClaiming: 'yes',
      },
    });
    initializedUpdateTarget.current = target;
  });
  useEffect(() => {
    if (!pathname.includes(`/${currentLocale}/dreps/workflow/profile/update`)) {
      initializedUpdateTarget.current = null;
      return;
    }
    initializeUpdate();
  }, [
    pathname,
    wallet.isConnected,
    currentLocale,
    user.dRepClaimInfo.dRepIDToClaimBech32,
  ]);

  const handleSetCurrentLocale = useCallback((locale: string) => {
    setCurrentLocale(locale);
  }, []);

  const openModal = useCallback(
    <T extends ModalType>(type: T, props?: ModalProps[T]) => {
      setModalState((prev) => {
        switch (type) {
          case ModalType.DELEGATION_RESULT:
            return {
              ...prev,
              delegationResult: props as DelegationResultProps,
            };
          case ModalType.DELEGATION:
            return {
              ...prev,
              delegationConfirmation: props as DelegationConfirmationProps,
            };
          case ModalType.LOGIN:
            return {
              ...prev,
              loginModal: {
                isOpen: true,
                hideCloseButton:
                  (props as ModalProps[ModalType.LOGIN])?.hideCloseButton ||
                  false,
              },
            };

          case ModalType.USERNAME:
            return {
              ...prev,
              usernameModal: {
                isOpen: true,
                hideCloseButton:
                  (props as ModalProps[ModalType.USERNAME])?.hideCloseButton ??
                  true,
              },
            };

          case ModalType.DREP_ERROR:
            return {
              ...prev,
              drepErrorModal: {
                isOpen: true,
              },
            };

          case ModalType.ACTION:
            return {
              ...prev,
              actionModal: {
                isOpen: true,
                props: props as ActionModalProps,
              },
            };

          case ModalType.TRANSACTION: {
            const txnProps = props as ModalProps[ModalType.TRANSACTION];
            return {
              ...prev,
              txnModal: {
                ...prev.txnModal,
                props: {
                  ...prev.txnModal,
                  isOpen: true,
                  ...txnProps,
                },
              },
            };
          }

          case ModalType.SAVE_JWT: {
            const saveJwtProps = props as ModalProps[ModalType.SAVE_JWT];
            return {
              ...prev,
              saveJwtModal: {
                isOpen: true,
                jwt: saveJwtProps?.jwt || null,
                refreshToken: saveJwtProps?.refreshToken || null,
                stakeKeyBech32: saveJwtProps?.stakeKeyBech32 || null,
                expiresAt: saveJwtProps?.expiresAt,
                metadata: saveJwtProps?.metadata || null,
                hideCloseButton: saveJwtProps?.hideCloseButton || false,
              },
            };
          }

          default:
            return prev;
        }
      });
    },
    [],
  );

  const closeModal = useCallback((type: ModalType) => {
    setModalState((prev) => {
      switch (type) {
        case ModalType.DELEGATION_RESULT:
          return { ...prev, delegationResult: null };
        case ModalType.DELEGATION:
          return { ...prev, delegationConfirmation: null };
        case ModalType.LOGIN:
          return {
            ...prev,
            loginModal: {
              ...prev.loginModal,
              isOpen: false,
            },
          };

        case ModalType.USERNAME:
          return {
            ...prev,
            usernameModal: {
              ...prev.usernameModal,
              isOpen: false,
            },
          };

        case ModalType.DREP_ERROR:
          return {
            ...prev,
            drepErrorModal: {
              isOpen: false,
            },
          };

        case ModalType.ACTION:
          return {
            ...prev,
            actionModal: {
              isOpen: false,
              props: null,
            },
          };

        case ModalType.TRANSACTION:
          return {
            ...prev,
            txnModal: {
              ...prev.txnModal,
              props: {
                ...prev.txnModal,
                isOpen: false,
              },
            },
          };

        case ModalType.SAVE_JWT:
          return {
            ...prev,
            saveJwtModal: {
              ...prev.saveJwtModal,
              isOpen: false,
            },
          };

        default:
          return prev;
      }
    });
  }, []);

  const setTxnLoading = useCallback((isLoading: boolean) => {
    setModalState((prev) => ({
      ...prev,
      txnModal: {
        ...prev.txnModal,
        isLoading,
      },
    }));
  }, []);

  const modalContextValue: ModalContextType = useMemo(
    () => ({
      ...modalState,
      openModal,
      closeModal,
      updateTxnModalState,
      setTxnLoading,
    }),
    [modalState],
  );

  const walletContextValue = useMemo(
    () => ({
      wallet,
      connectWallet,
      disconnectWallet,
      activeWallet: activeProvider,
      walletApi,
      signMessage,
      loginSignTransaction,
      loginHardwareWalletTransaction,
      initTransactionBuilder,
      buildCredentialFromBech32Key,
      buildVote,
      buildStakeKeyRegCert,
      buildVoteDelegationCert,
      buildDRepRetirementCert,
      buildDRepUpdateCert,
      signAndSubmitTransaction,
      latestEpoch,
      firstEpoch,
      user,
      setUserInfo,
      currentLocale,
      setCurrentLocale: handleSetCurrentLocale,
      handleRefreshUserJsonLd,
    }),
    [wallet, user, latestEpoch, firstEpoch, currentLocale, walletApi],
  );

  return (
    <GlobalContext.Provider
      value={{ ...walletContextValue, ...modalContextValue }}
    >
      {children}
      {signedInAddress &&
        signedInAddress === accountInfo?.stakeKeyBech32 &&
        isAuthenticated && (
          <SignedInNotice
            address={signedInAddress}
            onDismiss={() => setSignedInAddress(null)}
          />
        )}
      {sessionEnded && (
        <SessionEndedNotice
          finalFocus={returnFocus}
          onDismiss={dismissSessionEnded}
          onSignIn={() => requestSignIn()}
        />
      )}
      {sessionChange && sessionChange.reason !== 'wrong_network' && (
        <WalletSessionNotice
          change={sessionChange}
          onDismiss={dismissSessionChange}
          onSignIn={() => {
            dismissSessionChange();
            openModal(ModalType.LOGIN);
          }}
        />
      )}
      {sessionChange?.reason === 'wrong_network' && (
        <UserLoginModal
          initialNetworkChange={{
            walletNetwork: sessionChange.walletNetwork,
            expectedNetwork: sessionChange.expectedNetwork,
            walletId: sessionChange.walletId,
          }}
          onClose={dismissSessionChange}
          onSignedIn={setSignedInAddress}
        />
      )}
      {!sessionEnded &&
        !sessionChange &&
        (signInRequested || modalState.loginModal.isOpen) && (
          <UserLoginModal
            finalFocus={returnFocus}
            hideCloseButton={modalState.loginModal.hideCloseButton}
            onClose={(signedIn) => {
              if (!signedIn) cancelSignIn();
              closeModal(ModalType.LOGIN);
            }}
            onSignedIn={setSignedInAddress}
          />
        )}

      {modalState.drepErrorModal.isOpen && (
        <NotDRepErrorModal
          onConfirm={() => closeModal(ModalType.DREP_ERROR)}
          onCancel={() => closeModal(ModalType.DREP_ERROR)}
          onClose={() => closeModal(ModalType.DREP_ERROR)}
        />
      )}
      {modalState.usernameModal.isOpen && (
        <GovToolUserNameModal
          hideCloseButton={modalState.usernameModal.hideCloseButton}
          onClose={() => closeModal(ModalType.USERNAME)}
        />
      )}

      {modalState.actionModal.isOpen && modalState.actionModal.props && (
        <div className="blur-container fixed top-0 left-0 z-50 flex h-screen w-full items-center justify-center">
          <ActionModal
            {...modalState.actionModal.props}
            handleClose={() => closeModal(ModalType.ACTION)}
          />
        </div>
      )}

      {modalState.saveJwtModal.isOpen &&
        modalState.saveJwtModal.jwt &&
        modalState.saveJwtModal.stakeKeyBech32 && (
          <SaveJwtModal
            {...modalState.saveJwtModal}
            onClose={() => closeModal(ModalType.SAVE_JWT)}
          />
        )}

      {modalState.delegationResult && (
        <DelegationResult {...modalState.delegationResult} />
      )}
      {modalState.delegationConfirmation && (
        <DelegationConfirmation {...modalState.delegationConfirmation} />
      )}
      {modalState.txnModal.txnModalState.isOpen &&
        modalState.txnModal.txnModalState.type === 'delegationTxn' &&
        modalState.txnModal.txnModalState.pendingTx?.review && (
          <DelegationSigning
            state={modalState.txnModal.txnModalState}
            loading={modalState.txnModal.isLoading}
            onClose={modalState.txnModal.closeTxnModal}
            onWalletSign={(api) =>
              modalState.txnModal.handleWalletSign(
                api ?? modalState.txnModal.txnModalState.currentWalletApi,
              )
            }
            onDownload={modalState.txnModal.handleDownloadUnsigned}
            onSubmit={(file) =>
              modalState.txnModal.handleSubmitSignedTxFile(
                file,
                modalState.txnModal.txnModalState.currentWalletApi,
              )
            }
          />
        )}
      {modalState.txnModal.txnModalState.isOpen &&
        !(
          modalState.txnModal.txnModalState.type === 'delegationTxn' &&
          modalState.txnModal.txnModalState.pendingTx?.review
        ) && (
          <CardanoTxModal
            isPrepping={modalState.txnModal.txnModalState.isPrepping}
            onClose={modalState.txnModal.closeTxnModal}
            onWalletSign={() =>
              modalState.txnModal.handleWalletSign(
                modalState.txnModal.txnModalState.currentWalletApi,
              )
            }
            onDownloadUnsigned={modalState.txnModal.handleDownloadUnsigned}
            onSubmitSignedTx={(signedTxHash: File) =>
              modalState.txnModal.handleSubmitSignedTxFile(
                signedTxHash,
                modalState.txnModal.txnModalState.currentWalletApi,
              )
            }
            fileToDownload={modalState.txnModal.txnModalState.fileToDownload}
            currentNetwork={CONFIGURED_NETWORK_ID}
            error={modalState.txnModal.txnModalState.error}
            disableDownload={
              modalState.txnModal.userActionState.disableDownload
            }
            disableSigning={modalState.txnModal.userActionState.disableSigning}
            txHash={modalState.txnModal.txnModalState.txHash}
            txType={modalState.txnModal.txnModalState.type}
            isLoading={modalState.txnModal.isLoading}
            requiredSigningKey={
              Array.isArray(
                modalState.txnModal.txnModalState.pendingTx
                  ?.requiredSigningKeys,
              ) &&
              modalState.txnModal.txnModalState.pendingTx?.requiredSigningKeys
                .length > 0
                ? modalState.txnModal.txnModalState.pendingTx
                    ?.requiredSigningKeys[0].type
                : undefined
            }
          />
        )}
    </GlobalContext.Provider>
  );
};

/**
 * Hook to use the wallet context
 * @returns Wallet context
 */
export const useWallet = (): WalletContextType => {
  const context = useContext(GlobalContext);

  if (context === undefined) {
    throw new Error('useWallet must be used within a GlobalProvider');
  }

  return context as WalletContextType;
};
export const useModals = () => {
  const context = useContext(GlobalContext);

  if (context === undefined) {
    throw new Error('useModals must be used within a GlobalProvider');
  }

  return context as ModalContextType;
};
