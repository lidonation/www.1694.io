import type {
  AccountInfo,
  AuthenticationProvider,
  AuthResult,
  CardanoSignerConnectOptions,
} from '../../../types/auth';
import { parseSignerJSON } from '../cardanoSigner';
import {
  addressBech32ToHex,
  networkIdFromRewardAddress,
  toKeyHashHex,
} from '@/lib/cardano/address';
import { getProfileData } from '@/services/requests/getProfileData';
import { getRelatedPaymentAddrFromStakeAddr } from '@/services/requests/getRelatedPaymentAddrFromStakeAddr';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { getItemFromLocalStorage, decodeToken } from '@/lib';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';

export class CardanoSignerProvider implements AuthenticationProvider {
  private account: AccountInfo | null = null;
  private attempt = 0;
  supportsMessageSigning = false;
  supportsColdWallet = true;

  async connect(options: CardanoSignerConnectOptions): Promise<AuthResult> {
    const attempt = ++this.attempt;
    try {
      options.signal?.throwIfAborted();
      const credentials = parseSignerJSON(options.signatureJSON);
      const account = await this.loadAccount(options.challenge.stakeAddress);
      options.signal?.throwIfAborted();
      if (attempt !== this.attempt)
        return { success: false, errorCode: 'cancelled' };
      this.account = { ...account, loginCredentials: credentials };
      return { success: true, accountInfo: this.account };
    } catch (error) {
      let errorCode = 'service_unavailable';
      if (error instanceof Error && error.message === 'invalid_json')
        errorCode = 'invalid_json';
      if (options.signal?.aborted) errorCode = 'cancelled';
      return { success: false, errorCode };
    }
  }

  async reconnect(options?: { silent?: boolean }): Promise<AuthResult> {
    if (!options?.silent) return { success: false };
    const attempt = ++this.attempt;
    try {
      const token = getItemFromLocalStorage(LOGIN_TOKEN_1694);
      const { decoded, isExpired } = decodeToken(token);
      if (
        isExpired ||
        !decoded.exp ||
        !('stakeKey' in decoded) ||
        typeof decoded.stakeKey !== 'string'
      )
        return { success: false };
      const account = await this.loadAccount(decoded.stakeKey);
      if (attempt !== this.attempt) return { success: false };
      this.account = account;
      return { success: true, accountInfo: this.account };
    } catch {
      return { success: false };
    }
  }

  private async loadAccount(stakeAddress: string): Promise<AccountInfo> {
    if (networkIdFromRewardAddress(stakeAddress) !== CONFIGURED_NETWORK_ID)
      throw new Error('wrong_network');
    const [profile, related] = await Promise.all([
      getProfileData(stakeAddress),
      getRelatedPaymentAddrFromStakeAddr(stakeAddress),
    ]);
    return {
      address: related[0] ? addressBech32ToHex(related[0]) : '',
      addressBech32: related[0] || '',
      stakeKey: addressBech32ToHex(stakeAddress),
      stakeKeyBech32: stakeAddress,
      balance: profile?.walletBalance,
      registeredStakeKeysListState: [stakeAddress],
      loginCredentials: null,
      dRepInfo: {
        isDRep: Boolean(profile?.isDrep),
        dRepId: profile?.isDrep ? profile.selfDRepRaw : null,
        dRepIdBech32: profile?.isDrep ? profile.selfDRepView : null,
        dRepKeyHash:
          profile?.isDrep && profile.selfDRepRaw
            ? toKeyHashHex(profile.selfDRepRaw)
            : null,
        delegatedTo: profile?.isDrep
          ? profile.selfDRepView
          : profile?.delegatedToDRepView,
        votingPower: profile?.isDrep
          ? profile.selfVotingPower
          : profile?.delegatedToVotingPower,
      },
    };
  }

  async disconnect(): Promise<void> {
    this.attempt++;
    this.account = null;
  }
  async getAccountInfo(): Promise<AccountInfo | null> {
    return this.account;
  }
  isConnected(): boolean {
    return this.account !== null;
  }
}
