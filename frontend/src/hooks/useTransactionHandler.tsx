'use client';
import { walletMessageSigner } from '@/auth/walletMessageSigner';
import {
  BodyAfterSign,
  BodyToSign,
  CardanoApiWallet,
  MessageBodyAfterSign,
  Protocol,
  TxBody,
  Utxos,
} from '@/models/wallet';
import type { MeshTxBuilder } from '@meshsdk/transaction';
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { UTxO } from '@meshsdk/common';
import { DEFAULT_TXN_TTL } from '@/lib/cardano/constants';
import { isAdaOnlyUtxo } from '@/lib/cardano/utxo';
import {
  GovernanceTxParts,
  toGovernanceTxPartList,
} from '@/lib/cardano/governance';
import { readProtocolParameters } from '@/lib/protocolParameters';
import { getAddressUtxos } from '@/services/requests/getAddressUtxos';
import { usePostSubmitTransaction } from './usePostSubmitTransaction';
import { useVerifySignatures } from './useVerifySignatures';
import { AxiosError } from 'axios';

import type { TransactionReview } from '../../types/transactionReview';
import {
  TRANSACTION_CANCELLED,
  assertTransactionWallet,
  liveStakeAddress,
} from '@/lib/transactionReview';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { signingOutcome, submitWithOutcome } from '@/lib/transactionOutcome';

interface GetUtxosOptions {
  address?: string;
  external?: boolean;
}

export type TxnTypes =
  | 'loginViaMessageSigning'
  | 'loginViaExpiredTxnSigning'
  | 'delegationTxn'
  | 'submitMetadataTxn';

export type RequiredSigningKeyType = 'payment' | 'stake' | 'drep';
export enum RequiredSigningKeyTypesEnum {
  PAYMENT = 'payment',
  STAKE = 'stake',
  DREP = 'drep',
}
export interface RequiredSigningKey {
  type: RequiredSigningKeyType;
  value: string;
}

export enum TxnTypesEnum {
  LOGIN_VIA_MESSAGE_SIGNING = 'loginViaMessageSigning',
  LOGIN_VIA_EXPIRED_TXN_SIGNING = 'loginViaExpiredTxnSigning',
  DELEGATION_TXN = 'delegationTxn',
  SUBMIT_METADATA_TXN = 'submitMetadataTxn',
}

export type ObjectToSignType = 'transaction' | 'message';

export interface TxnModalState {
  isOpen: boolean;
  currentWalletApi?: CardanoApiWallet;
  isPrepping: boolean;
  isSubmitting?: boolean;
  expiresAt?: number;
  fileToDownload?: string;
  pendingTx: PendingTransaction | null;
  txHash?: string;
  resolve: ((value: any) => void) | null;
  reject: ((reason?: any) => void) | null;
  type: TxnTypes;
  error?: string;
}

export type TxnModalProps = TxnModalState & {
  disableDownload: boolean;
  disableSigning: boolean;
};

interface HandleTransactionParams {
  [key: string]: any;
  /**
   * The key to sign the message or transaction with.
   */
  signingKey?: string;
  /**
   * The key(s) **required** to sign the message with, if applicable. Currently only used for message signing.
   */
  requiredSigningKeys?: RequiredSigningKey[];
  txBuilder?: MeshTxBuilder;
  /** Certificates and/or votes to include, in order. */
  certBuilder?: GovernanceTxParts;
}

interface PendingTransaction {
  review?: TransactionReview;
  type: TxnTypes;
  txBuilder?: MeshTxBuilder;
  certBuilder?: GovernanceTxParts;
  /**
   * The key to sign the message or transaction with.
   */
  signingKey?: string;
  /**
   * The key(s) **required** to sign the message with, if applicable. Currently only used for message signing.
   */
  requiredSigningKeys?: RequiredSigningKey[];
  /** Unsigned transaction, CBOR hex. */
  transaction?: string;
  message?: string;
  objectToSign?: ObjectToSignType;
}

interface TransactionHandlerProps {
  walletState: {
    changeAddress: undefined | string;
    usedAddress: undefined | string;
    balance: number | undefined;
  };
  updateTxnModalState?: (options: Partial<TransactionHandler>) => void;
}

export interface TransactionHandler {
  txnModalState: TxnModalState;
  userActionState: {
    disableDownload: boolean;
    disableSigning: boolean;
  };
  isLoading: boolean;
  handleTransaction: (
    walletApi: CardanoApiWallet,
    type: TxnTypes,
    params?: HandleTransactionParams,
    options?: {
      disableSigning?: boolean;
      disableDownload?: boolean;
      deriveUtxosFrom?: string;
      review?: TransactionReview;
      objectToSign?: ObjectToSignType;
      message?: string;
    },
  ) => Promise<any>;
  handleWalletSign: (walletApi: CardanoApiWallet) => Promise<any>;
  handleDownloadUnsigned: () => Promise<any>;
  handleSubmitSignedTxFile: (
    signedTxFile: File,
    walletApi: CardanoApiWallet,
  ) => Promise<any>;
  closeTxnModal: () => void;
  getUtxos: (
    enabledApi: CardanoApiWallet,
    options?: GetUtxosOptions,
  ) => Promise<Utxos | undefined>;
  getTxUnspentOutputs: (utxos: Utxos) => Promise<UTxO[]>;
  prepExpiredTxn: (
    txBuilder: MeshTxBuilder,
    walletApi: CardanoApiWallet,
  ) => Promise<{ transaction: string }>;
  buildFinalTx: (
    walletApi: CardanoApiWallet,
    certBuilder?: GovernanceTxParts,
    options?: { deriveUtxosFrom?: string; protocolParams?: Protocol },
  ) => Promise<{ transaction: string }>;
  prepareTxBody: (
    pendingTx: PendingTransaction,
    walletApi: CardanoApiWallet,
    options?: { deriveUtxosFrom?: string },
  ) => Promise<{
    transaction?: string;
    signingKey?: string;
    message?: string;
  }>;
  filterUtxosByTokenType: (utxos: UTxO[]) => UTxO[];
}

export { DEFAULT_TXN_TTL };

/**
 * Mesh's transaction builder and Cardano core are several MB; load them only
 * when a transaction is actually prepared, signed or read.
 */
const loadCardanoTx = () => import('@/lib/cardano/transaction');
export function useTransactionHandler({
  walletState,
  updateTxnModalState,
}: TransactionHandlerProps) {
  const generation = useRef(0);
  const signing = useRef(false);
  const submitting = useRef(false);
  const [txnModalState, setTxnModalState] = useState<TxnModalState>({
    isOpen: false,
    isPrepping: false,
    pendingTx: null,
    txHash: '',
    resolve: null,
    reject: null,
    type: 'submitMetadataTxn',
    currentWalletApi: undefined,
  });
  const { verifySignatures } = useVerifySignatures();
  const [isLoading, setIsLoading] = useState(false);
  const [userActionState, setUserActionState] = useState({
    disableDownload: false,
    disableSigning: false,
  });

  const published = useRef(false);
  useEffect(() => {
    const handler = {
      txnModalState,
      buildFinalTx,
      closeTxnModal,
      handleTransaction,
      handleWalletSign,
      handleDownloadUnsigned,
      handleSubmitSignedTxFile,
      getUtxos,
      getTxUnspentOutputs,
      prepExpiredTxn,
      filterUtxosByTokenType,
      isLoading,
      prepareTxBody,
      userActionState,
    } as TransactionHandler;
    if (published.current) {
      updateTxnModalState(handler);
      return;
    }
    // The first publish follows hydration. As an urgent update it would make
    // React hydrate every remaining part of the page in one blocking task.
    published.current = true;
    startTransition(() => updateTxnModalState(handler));
  }, [txnModalState, isLoading, userActionState]);

  const { mutateAsync } = usePostSubmitTransaction();

  const getUtxos = async (
    enabledApi?: CardanoApiWallet,
    options?: GetUtxosOptions,
  ): Promise<Utxos | undefined> => {
    try {
      let utxos: UTxO[];
      if (options?.external && options?.address) {
        const [{ utxoFromStandardized }, backendUtxos] = await Promise.all([
          loadCardanoTx(),
          getAddressUtxos(options.address),
        ]);
        utxos = backendUtxos.map(utxoFromStandardized);
      } else {
        if (!enabledApi) {
          throw new Error('No wallet API provided to get UTXOs');
        }
        // Get UTXOs from connected wallet
        const [{ utxoFromCbor }, rawUtxos] = await Promise.all([
          loadCardanoTx(),
          enabledApi.getUtxos(),
        ]);
        utxos = (rawUtxos ?? []).map(utxoFromCbor);
      }

      const { summarizeUtxo } = await loadCardanoTx();
      return utxos.map(summarizeUtxo);
    } catch (err) {
      console.error('Error getting UTXOs:', err);
      throw err;
    }
  };

  const getTxUnspentOutputs = useCallback(
    async (utxos: Utxos) => utxos.map(({ utxo }) => utxo),
    [],
  );

  const prepExpiredTxn = async (
    txBuilder: MeshTxBuilder,
    walletApi: CardanoApiWallet,
    options?: { deriveUtxosFrom?: string },
  ) => {
    try {
      const utxos = await getUtxos(walletApi, {
        address: options?.deriveUtxosFrom,
        external: Boolean(options?.deriveUtxosFrom),
      });
      if (!utxos?.length) throw new Error('No UTXOs available');

      const { buildExpiredLoginTransaction } = await loadCardanoTx();
      const transaction = await buildExpiredLoginTransaction({
        builder: txBuilder,
        utxos: await getTxUnspentOutputs(utxos),
        outputAddress: walletState.usedAddress,
        changeAddress: options?.deriveUtxosFrom || walletState.changeAddress,
      });

      return { transaction };
    } catch (error) {
      console.error('Prepping expired txn error:', error);
      throw new Error(`Prepping expired txn failed: ${error.message || error}`);
    }
  };

  const filterUtxosByTokenType = (utxos: UTxO[]): UTxO[] =>
    // Only ADA-only UTxOs are spent, so no native tokens/NFTs are moved.
    utxos.filter(isAdaOnlyUtxo);

  const buildFinalTx = async (
    walletApi: CardanoApiWallet,
    certBuilder?: GovernanceTxParts,
    options?: { deriveUtxosFrom?: string; protocolParams?: Protocol },
  ) => {
    try {
      if (!walletState.usedAddress || !walletState.changeAddress) {
        throw new Error('Wallet addresses not available');
      }

      const protocolParams =
        options?.protocolParams ?? (await readProtocolParameters());

      const utxos = await getUtxos(walletApi, {
        address: options?.deriveUtxosFrom,
        external: Boolean(options?.deriveUtxosFrom),
      });
      if (!utxos?.length) throw new Error('No UTXOs available');

      const { buildGovernanceTransaction, estimateTtlSlot } =
        await loadCardanoTx();
      const transaction = await buildGovernanceTransaction({
        protocol: protocolParams,
        utxos: filterUtxosByTokenType(await getTxUnspentOutputs(utxos)),
        changeAddress: options?.deriveUtxosFrom || walletState.changeAddress,
        parts: toGovernanceTxPartList(certBuilder),
        ttlSlot: estimateTtlSlot(),
      });

      return { transaction };
    } catch (error) {
      console.error('Error building final transaction:', error);
      throw error;
    }
  };

  const prepareTxBody = async (
    pendingTx: PendingTransaction,
    walletApi: CardanoApiWallet,
    options?: { deriveUtxosFrom?: string },
  ): Promise<{
    transaction?: string;
    signingKey?: string;
    message?: string;
  }> => {
    try {
      if (pendingTx.type === 'loginViaMessageSigning')
        return {
          signingKey: pendingTx?.signingKey,
          message: pendingTx?.message,
        };
      if (pendingTx.type === 'loginViaExpiredTxnSigning') {
        if (!pendingTx.txBuilder) throw new Error('Arguments not ready');
        return prepExpiredTxn(pendingTx.txBuilder, walletApi, options);
      }

      if (
        pendingTx.type === 'delegationTxn' ||
        pendingTx.type === 'submitMetadataTxn'
      ) {
        const { transaction } = await buildFinalTx(
          walletApi,
          pendingTx.certBuilder,
          {
            ...options,
            // Build with the parameters the person reviewed (deposit shown).
            protocolParams: pendingTx.review?.protocolParams,
          },
        );

        return { transaction };
      }

      return null;
    } catch (error) {
      console.error('Error preparing transaction:', error);
      throw error;
    }
  };

  const openTxnModal = async (
    pendingTx: PendingTransaction,
    walletApi: CardanoApiWallet,
    options?: { deriveUtxosFrom?: string },
  ): Promise<any> => {
    if (submitting.current) throw new Error('transactionInProgress');
    const attempt = ++generation.current;
    try {
      setTxnModalState((prev) => ({
        ...prev,
        isOpen: true,
        isPrepping: true,
        pendingTx,
        type: pendingTx.type,
        currentWalletApi: walletApi,
      }));

      const preparedTx = await prepareTxBody(pendingTx, walletApi, options);
      if (attempt !== generation.current)
        throw new Error(TRANSACTION_CANCELLED);

      return new Promise((resolve, reject) => {
        setTxnModalState((prev) => ({
          ...prev,
          isPrepping: false,
          expiresAt: Date.now() + DEFAULT_TXN_TTL * 1000,
          pendingTx: { ...pendingTx, ...preparedTx },
          resolve,
          reject,
        }));
      });
    } catch (error) {
      if (attempt !== generation.current) throw error;
      setTxnModalState((prev) => ({
        ...prev,
        isOpen: false, // close modal on error
        isPrepping: false,
        error: error.message,
      }));
      console.error('Error opening transaction modal:', error);
      throw error;
    }
  };

  const isExpired = () =>
    txnModalState.expiresAt !== undefined &&
    Date.now() >= txnModalState.expiresAt;

  // Sends a reviewed transaction once; the modal cannot close while it is in flight.
  const submitReviewedTransaction = async (
    signedTx: string,
    attempt: number,
    submit: () => Promise<string>,
    signingWallet?: CardanoApiWallet,
  ) => {
    const { transactionId } = await loadCardanoTx();
    if (attempt !== generation.current) throw new Error(TRANSACTION_CANCELLED);
    if (isExpired()) throw new Error('transactionExpired');
    submitting.current = true;
    setTxnModalState((prev) => ({ ...prev, isSubmitting: true }));
    try {
      const hash = transactionId(signedTx);
      const review = txnModalState.pendingTx.review;
      await review?.beforeSubmit?.(hash);
      if (signingWallet && review)
        await assertTransactionWallet(
          signingWallet,
          review.expectedStakeAddress,
          liveStakeAddress,
          CONFIGURED_NETWORK_ID,
        );
      else if (
        review &&
        (await liveStakeAddress()) !== review.expectedStakeAddress
      )
        throw new Error('sessionChanged');
      if (attempt !== generation.current)
        throw new Error(TRANSACTION_CANCELLED);
      if (isExpired()) throw new Error('transactionExpired');
      review?.onSubmitting?.(hash);
      return await submitWithOutcome(hash, submit);
    } finally {
      submitting.current = false;
      if (attempt === generation.current)
        setTxnModalState((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  const closeTxnModal = () => {
    if (submitting.current) return;
    generation.current++;
    if (txnModalState.reject) {
      txnModalState.reject(new Error(TRANSACTION_CANCELLED));
    }
    setTxnModalState({
      isOpen: false,
      isPrepping: false,
      pendingTx: null,
      txHash: '',
      resolve: null,
      reject: null,
      type: 'submitMetadataTxn',
    });
    setIsLoading(false);
  };

  const handleWalletSign = async (walletApi: any) => {
    if (signing.current) return;
    signing.current = true;
    const attempt = generation.current;
    setIsLoading(true);
    try {
      const { pendingTx } = txnModalState;
      if (pendingTx.review) {
        await assertTransactionWallet(
          walletApi,
          pendingTx.review.expectedStakeAddress,
          liveStakeAddress,
          CONFIGURED_NETWORK_ID,
        );
        if (attempt !== generation.current)
          throw new Error(TRANSACTION_CANCELLED);
        if (isExpired()) throw new Error('transactionExpired');
      }

      if (pendingTx.type === 'loginViaMessageSigning') {
        const messageToSign = pendingTx.message || `Verify DRep`;
        const payloadBuffer = Buffer.from(messageToSign).toString('hex');

        const allowsAddressSigning =
          pendingTx.requiredSigningKeys?.length === 1 &&
          pendingTx.requiredSigningKeys.every(({ type }) => type !== 'drep');
        const sign = walletMessageSigner(
          walletApi,
          allowsAddressSigning ? 'prefer-cip95' : 'require-cip95',
        );
        if (!sign || !pendingTx.signingKey)
          throw new Error('Wallet signing is unavailable');
        const signResult = await sign(pendingTx.signingKey, payloadBuffer);
        const result = { signature: signResult.signature, key: signResult.key };

        if (txnModalState.resolve) {
          txnModalState.resolve(result);
        }

        closeTxnModal();
        return result;
      }

      if (!pendingTx?.transaction) {
        throw new Error('Transaction not prepared');
      }

      try {
        let txVkeyWitnessesHex: string;
        try {
          txVkeyWitnessesHex = await walletApi.signTx(
            pendingTx.transaction,
            true,
          );
        } catch (error) {
          if (attempt !== generation.current)
            throw new Error(TRANSACTION_CANCELLED);
          if (pendingTx.review) {
            const outcome = signingOutcome(error);
            txnModalState.resolve?.(outcome);
            closeTxnModal();
            return outcome;
          }
          throw error;
        }
        if (attempt !== generation.current)
          throw new Error(TRANSACTION_CANCELLED);
        const { assembleSignedTransaction, firstVkeyWitness } =
          await loadCardanoTx();
        const signedTx = assembleSignedTransaction(
          pendingTx.transaction,
          txVkeyWitnessesHex,
        );
        if (pendingTx.type === 'loginViaExpiredTxnSigning') {
          const { signature, vkey } = firstVkeyWitness(signedTx);

          if (txnModalState.resolve) {
            txnModalState.resolve({ signature, vkey });
          }
          closeTxnModal();
          return { signature, vkey };
        }

        if (
          pendingTx.type === 'delegationTxn' ||
          pendingTx.type === 'submitMetadataTxn'
        ) {
          if (pendingTx.review) {
            await assertTransactionWallet(
              walletApi,
              pendingTx.review.expectedStakeAddress,
              liveStakeAddress,
              CONFIGURED_NETWORK_ID,
            );
            if (attempt !== generation.current)
              throw new Error(TRANSACTION_CANCELLED);
            // The wallet prompt may stay open past the reviewed TTL.
            if (isExpired()) throw new Error('transactionExpired');
          }
          if (pendingTx.review) {
            const outcome = await submitReviewedTransaction(
              signedTx,
              attempt,
              () => walletApi.submitTx(signedTx),
              walletApi,
            );
            txnModalState.resolve?.(outcome);
            closeTxnModal();
            return outcome;
          }
          const txHash = await walletApi.submitTx(signedTx);
          txnModalState.resolve?.({ resultHash: txHash });
          closeTxnModal();
          return { resultHash: txHash };
        }
      } catch (error) {
        console.error('Wallet signing failed:', error);
        throw error;
      } finally {
        if (attempt === generation.current) setIsLoading(false);
      }
    } catch (error) {
      console.error('Wallet signing failed:', error);
      throw error;
    } finally {
      signing.current = false;
      if (attempt === generation.current) setIsLoading(false);
    }
  };

  const handleDownloadUnsigned = async () => {
    setIsLoading(true);
    try {
      const { pendingTx } = txnModalState;
      let cborHex = '';
      let cliFormat: BodyToSign;

      switch (pendingTx.objectToSign) {
        case 'message':
          if (!pendingTx?.message) {
            throw new Error('Message not prepared');
          }
          cborHex = Buffer.from(pendingTx.message).toString('hex');
          cliFormat = cborHex;
          break;
        case 'transaction':
          if (!pendingTx?.transaction) {
            throw new Error('Transaction not prepared');
          }
          cborHex = pendingTx.transaction;
          cliFormat = {
            type: 'Unwitnessed Tx ConwayEra',
            description: 'Ledger Cddl Format',
            cborHex,
          };
          break;
        default:
          throw new Error('Invalid object to sign');
      }

      const txCborHex = pendingTx.transaction ?? null;

      const blob = new Blob([JSON.stringify(cliFormat, null, 2)], {
        type:
          pendingTx.objectToSign === 'message'
            ? 'text/plain'
            : 'application/json',
      });
      const url = window.URL.createObjectURL(blob);
      const fileName =
        pendingTx?.objectToSign === 'message'
          ? `tx${Date.now()}.txt`
          : `tx${Date.now()}.draft`;
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      const txHash = pendingTx?.transaction
        ? (await loadCardanoTx()).transactionId(pendingTx.transaction)
        : '';
      setTxnModalState((prev) => ({
        ...prev,
        fileToDownload: fileName,
        txHash,
      }));

      return txCborHex;
    } catch (error) {
      console.error('Download unsigned transaction failed:', error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitSignedTxFile = async (
    signedTxFile: File,
    walletApi: any,
  ) => {
    if (signing.current) return;
    signing.current = true;
    const attempt = generation.current;
    setIsLoading(true);
    try {
      const {
        pendingTx: { objectToSign, requiredSigningKeys },
      } = txnModalState;
      const fileContent = await signedTxFile.text();
      const content = JSON.parse(fileContent) as BodyAfterSign;
      const { firstVkeyWitness, parseTransactionCbor } = await loadCardanoTx();
      let signedTx: string;

      if (objectToSign === 'transaction') {
        signedTx = parseTransactionCbor((content as TxBody).cborHex);
      }

      if (txnModalState.resolve) {
        switch (txnModalState.type) {
          case 'loginViaMessageSigning':
            switch (objectToSign) {
              case 'message':
                const { COSE_Sign1_hex, COSE_Key_hex } =
                  content as MessageBodyAfterSign;
                //if required keys is not empty, check if the key is in the response
                if (requiredSigningKeys?.length) {
                  const res = await verifySignatures({
                    address: requiredSigningKeys[0].value,
                    signatures: {
                      signature: COSE_Sign1_hex,
                      vkey: COSE_Key_hex,
                    },
                  });
                  if (res.payloadResultMatch) {
                    txnModalState.resolve({
                      signature: COSE_Sign1_hex,
                      key: COSE_Key_hex,
                    });
                  } else {
                    throw new Error(
                      'The message signature is invalid. Please use the required signing key',
                    );
                  }
                }
                //if no required keys, resolve the promise
                txnModalState.resolve({
                  signature: COSE_Sign1_hex,
                  key: COSE_Key_hex,
                });
                break;
              case 'transaction':
                const { signature, vkey } = firstVkeyWitness(signedTx);
                txnModalState.resolve({ signature, key: vkey });
                break;
              default:
                throw new Error('Invalid object to sign');
            }
            break;
          case 'loginViaExpiredTxnSigning':
            txnModalState.resolve(firstVkeyWitness(signedTx));
            break;
          case 'delegationTxn':
          case 'submitMetadataTxn':
            try {
              const review = txnModalState.pendingTx.review;
              if (review) {
                if ((await liveStakeAddress()) !== review.expectedStakeAddress)
                  throw new Error('sessionChanged');
                if (attempt !== generation.current)
                  throw new Error(TRANSACTION_CANCELLED);
                if (isExpired()) throw new Error('transactionExpired');
                const { transactionId } = await loadCardanoTx();
                if (
                  transactionId(signedTx) !==
                  transactionId(txnModalState.pendingTx.transaction)
                )
                  throw new Error('signedTransactionMismatch');
                if (attempt !== generation.current)
                  throw new Error(TRANSACTION_CANCELLED);
              }
              if (review) {
                const outcome = await submitReviewedTransaction(
                  signedTx,
                  attempt,
                  async () => {
                    if (txnModalState.currentWalletApi)
                      return txnModalState.currentWalletApi.submitTx(signedTx);
                    return mutateAsync({ tx: signedTx });
                  },
                  txnModalState.currentWalletApi,
                );
                txnModalState.resolve(outcome);
              } else {
                const txHash = await handleSubmitTxToCardano(signedTx);
                txnModalState.resolve({ resultHash: txHash });
              }
            } catch (error) {
              console.error('Submit signed transaction failed:', error);
              // Handle missing signatures error
              if (error.message?.includes('Some signatures are missing')) {
                const { missingSignatories } = JSON.parse(
                  error.message.split('Data: ')[1],
                );
                throw new Error(
                  `Transaction is missing signatures from: ${missingSignatories
                    .map((sig) => sig.slice(0, 8))
                    .join(', ')}`,
                );
              }
              if (
                error?.message.includes(
                  'The transaction references an unknown delegate representative',
                )
              ) {
                throw new Error(
                  'You most likely used a wrong DRep signature when signing the transaction',
                );
              }
              if (
                error.message?.includes(
                  'transaction is outside of its validity interval',
                )
              ) {
                throw new Error('Expired transaction');
              }
              throw error;
            }
            break;
          default:
            txnModalState.resolve(signedTx);
            break;
        }
      }

      closeTxnModal();
      return signedTx;
    } catch (error) {
      if (attempt !== generation.current) throw error;
      console.error('Submit signed transaction failed:', error);
      // Add error state to modal
      setTxnModalState((prev) => ({
        ...prev,
        error:
          error instanceof AxiosError
            ? error.response?.data?.message
            : error instanceof Error
              ? error?.message
              : String(error),
      }));
      throw error;
    } finally {
      signing.current = false;
      if (attempt === generation.current) setIsLoading(false);
    }
  };

  const handleSubmitTxToCardano = async (signedTx: string) => {
    if (!signedTx) {
      throw new Error('No signed transaction provided');
    }
    try {
      if (txnModalState.currentWalletApi) {
        const txHash = await txnModalState.currentWalletApi.submitTx(signedTx);
        return txHash as string;
      }

      //if walletApi is not available, use the mutateAsync function
      const txHash = await mutateAsync({
        tx: signedTx,
      });
      return txHash as string;
    } catch (err) {
      console.error('Error submitting transaction to Cardano', err);
      throw new Error(
        err instanceof Error ? err.message : 'Error submitting transaction',
      );
    }
  };

  const handleTransaction = async (
    walletApi: CardanoApiWallet,
    type: TxnTypes,
    params?: HandleTransactionParams,
    options?: {
      disableSigning?: boolean;
      disableDownload?: boolean;
      deriveUtxosFrom?: string;
      review?: TransactionReview;
      objectToSign?: ObjectToSignType;
      message?: string;
    },
  ) => {
    try {
      setUserActionState({
        disableSigning: options?.disableSigning ?? false,
        disableDownload: options?.disableDownload ?? false,
      });

      const objectToSign = options?.objectToSign || 'transaction';

      const result = await openTxnModal(
        {
          type,
          objectToSign,
          message: options?.message,
          ...params,
          review: options?.review,
        },
        walletApi,
        { deriveUtxosFrom: options?.deriveUtxosFrom },
      );
      return result;
    } catch (error) {
      console.error(`${type} transaction failed:`, error);
      throw error;
    }
  };

  return {
    txnModalState,
    userActionState,
    isLoading,
    handleTransaction,
    handleWalletSign,
    handleDownloadUnsigned,
    handleSubmitSignedTxFile,
    closeTxnModal,
  } as TransactionHandler;
}
