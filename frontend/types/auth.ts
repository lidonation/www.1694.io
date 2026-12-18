import { CardanoApiWallet } from '@/models/wallet';

export type WalletAuthStep = 'connecting' | 'signing' | 'verifying';

export interface WalletAuthProgress {
  step: WalletAuthStep;
  stakeAddress?: string;
}

export type WalletAuthOutcome =
  | { kind: 'declined'; step: WalletAuthStep }
  | { kind: 'wrong_network'; walletNetwork: number; expectedNetwork: number }
  | { kind: 'verification_failed' }
  | { kind: 'failed' }
  | { kind: 'cancelled' };

export interface WalletConnectOptions {
  walletName: string;
  rememberMe?: boolean;
  silent?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: WalletAuthProgress) => void;
}

export interface AuthResult {
  session?: SessionInfo;
  outcome?: WalletAuthOutcome;
  success: boolean;
  accountInfo?: AccountInfo;
  walletApi?: CardanoApiWallet;
  error?: string;
  errorCode?: string;
}

export interface SessionInfo {
  stakeKey: string;
  loginMethod: AuthMethod | 'linked_role';
  linkedDrepId?: string;
  expiresAt: string;
}

export interface AccountInfo {
  address: string;
  addressBech32: string;
  stakeKey?: string;
  stakeKeyBech32?: string;
  registeredStakeKeysListState?: string[];
  balance?: string;
  loginCredentials?: {
    challengeId?: string;
    signature: string;
    key: string;
  } | null;
  dRepInfo?: {
    isDRep: boolean;
    dRepId: string | null;
    dRepIdBech32?: string | null;
    /** DRep key hash, hex. */
    dRepKeyHash?: string | null;
    votingPower?: string;
    delegatedTo?: string;
    delegatedToVotingPower?: string;
  };
}

export interface SignatureData {
  signature: string;
  key: string;
}

export interface AuthenticationProvider {
  connect(params?: any): Promise<AuthResult>;
  reconnect?(params?: any): Promise<AuthResult>;
  disconnect(): Promise<void>;

  getAccountInfo(): Promise<AccountInfo | null>;
  isConnected(): boolean;
  supportsMessageSigning?: boolean;
  supportsColdWallet?: boolean;
}

export enum AuthMethod {
  HOT_WALLET = 'hot_wallet',
  CARDANO_SIGNER = 'cardano_signer',
}

export class UnifiedLoginDto {
  stakeKey: string;
  signature: string;
  signatureKey: string;
  method: AuthMethod;
  address?: string;
  challengeId?: string;
  rememberMe?: boolean;
}

export interface CardanoSignerChallenge {
  challengeId: string;
  stakeAddress: string;
  dataHex: string;
  expiresAt: string;
  networkId: number;
}

export interface CardanoSignerConnectOptions {
  challenge: CardanoSignerChallenge;
  signatureJSON: string;
  rememberMe?: boolean;
  signal?: AbortSignal;
}
