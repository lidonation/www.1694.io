'use client';
import React, { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Box,
  CircularProgress,
} from '@mui/material';
import { useTranslations } from 'next-intl';
import { parseSignerJSON } from '@/auth/cardanoSigner';
import { SignerCommand } from '@/components/signing/SignerCommand';
import { SignerJSONInput } from '@/components/signing/SignerJSONInput';
import { Button as SignerButton } from '@/components/ui/Button';
import Button from './Button';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import CopySnippet from './CopySnippet';
import {
  RequiredSigningKeyType,
  TxnTypes,
} from '@/hooks/useTransactionHandler';
import { helperSnippets } from '@/models/helperSnippets';
import { ModalWrapper } from './modal/ModalWrapper';

interface CardanoTxModalProps {
  isPrepping?: boolean;
  fileToDownload?: string;
  onClose?: () => void;
  onWalletSign?: () => Promise<any>;
  onDownloadUnsigned?: () => Promise<any>;
  onSubmitSignedTx?: (signedTx: File) => Promise<any>;
  disableSigning?: boolean;
  disableDownload?: boolean;
  txHash?: string;
  message?: string;
  txType?: TxnTypes;
  error?: string;
  currentNetwork?: number;
  isLoading?: boolean;
  requiredSigningKey?: RequiredSigningKeyType;
}

const CardanoTxModal = ({
  isPrepping = false,
  fileToDownload = 'tx.raw',
  onClose = () => {},
  onWalletSign,
  onDownloadUnsigned,
  onSubmitSignedTx,
  disableDownload = false,
  disableSigning = false,
  txHash = '',
  message,
  error = '',
  txType,
  currentNetwork,
  isLoading = false,
  requiredSigningKey,
}: CardanoTxModalProps) => {
  const t = useTranslations('signedMessage');
  const [step, setStep] = useState<'initial' | 'download' | 'message'>(
    'initial',
  );
  const isMessage = txType === 'loginViaMessageSigning' && Boolean(message);
  const ETA =
    txType === 'loginViaExpiredTxnSigning' ||
    txType === 'loginViaMessageSigning'
      ? 0
      : 60; //usually expired
  const [timeLeft, setTimeLeft] = useState(ETA * 60);
  // Restart the countdown when the transaction type changes (adjusted during
  // render rather than in an effect, so no stale frame is shown).
  const [timerTxType, setTimerTxType] = useState(txType);
  if (timerTxType !== txType) {
    setTimerTxType(txType);
    setTimeLeft(ETA * 60);
  }
  const { addErrorAlert } = useGlobalNotifications();
  const [signedTxFile, setSignedTxFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let timer;
    if (step === 'download' && timeLeft > 0) {
      timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            handleClose();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [step, timeLeft]);

  const renderPreppingContent = () => (
    <>
      <DialogTitle>Preparing Transaction</DialogTitle>
      <DialogContent>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 2,
            py: 4,
          }}
        >
          <CircularProgress size={40} />
          <Typography>Preparing your transaction...</Typography>
        </Box>
      </DialogContent>
    </>
  );

  const formatTime = (seconds) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handleClose = () => {
    setStep('initial');
    setTimeLeft(ETA * 60);
    setSignedTxFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onClose();
  };

  const handleDownloadChoice = async () => {
    setStep('download');
    await onDownloadUnsigned();
  };

  const handleWalletSign = async () => {
    try {
      await onWalletSign();
      handleClose();
    } catch (error) {
      console.error('Error signing with wallet:', error);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      setSignedTxFile(event.target.files[0]);
    }
  };

  const renderSnippetContent = (txnType: TxnTypes) => {
    switch (txnType) {
      case 'loginViaMessageSigning':
        return helperSnippets.find((s) => s.type === 'messageSigning');
      case 'loginViaExpiredTxnSigning':
        return helperSnippets.find((s) => s.type === 'signExpiredTxn');
      case 'delegationTxn':
        return helperSnippets.find((s) => s.type === 'signDelegationTxn');
      case 'submitMetadataTxn':
        return helperSnippets.find((s) => s.type === 'signUpdateMetadataTxn');
      default:
        return null;
    }
  };

  const handleSubmitSignedTx = async () => {
    if (!signedTxFile) return;

    try {
      await onSubmitSignedTx(signedTxFile);
      handleClose();
    } catch (error) {
      console.error('Error submitting signed transaction:', error);
      addErrorAlert('Error submitting signed transaction ' + String(error));
    }
  };

  const renderErrorContent = (error: string) => {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          mb: 2,
          p: 2,
          bgcolor: 'rgba(255, 51, 51, 0.1)',
          borderRadius: 1,
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <CopySnippet extraText={error} isError />
        </Box>
      </Box>
    );
  };

  const renderInitialContent = () => (
    <>
      <DialogTitle>Choose Signing Method</DialogTitle>
      <DialogContent>
        <Typography variant="body1" sx={{ mb: 3 }}>
          Select how you would like to sign your Cardano transaction
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Button
            variant="contained"
            handleClick={handleWalletSign}
            disabled={isLoading || disableSigning}
          >
            {isLoading ? (
              <CircularProgress size={24} />
            ) : (
              'Sign with Connected Wallet'
            )}
          </Button>
          {isMessage ? (
            <SignerButton
              variant="secondary"
              disabled={isLoading || disableDownload}
              onClick={() => setStep('message')}
            >
              {t('offlineTitle')}
            </SignerButton>
          ) : (
            <Button
              bgcolor="transparent"
              variant="outlined"
              handleClick={handleDownloadChoice}
              disabled={isLoading || disableDownload}
            >
              <img src="/svgs/download.svg" alt="download" />
              Download Unsigned Transaction
            </Button>
          )}
        </Box>
      </DialogContent>
    </>
  );

  const renderMessageContent = (payload: string) => {
    const dataHex = Buffer.from(payload, 'utf8').toString('hex');
    const key = requiredSigningKey ?? 'stake';
    const network = currentNetwork === 1 ? '' : ' --testnet';
    return (
      <>
        <DialogTitle>{t('offlineTitle')}</DialogTitle>
        <DialogContent className="space-y-space-4">
          <SignerCommand
            command={`cardano-signer sign --cip30 --json --data-hex ${dataHex} --secret-key ${key}.skey --address ${key}.addr${network}`}
          />
          <SignerJSONInput
            busy={isLoading}
            onSubmit={(json) => {
              parseSignerJSON(json);
              void Promise.resolve(
                onSubmitSignedTx?.(
                  new File([json], 'signature.json', {
                    type: 'application/json',
                  }),
                ),
              )
                .then(handleClose)
                .catch((failure) => addErrorAlert(String(failure)));
            }}
          />
          <p>{t('offlineTransfer')}</p>
          <SignerButton
            variant="secondary"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([payload], { type: 'text/plain' }),
              );
              const link = document.createElement('a');
              link.href = url;
              link.download = 'challenge.txt';
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            {t('offlineDownload')}
          </SignerButton>
        </DialogContent>
      </>
    );
  };

  const renderDownloadContent = () => (
    <>
      <DialogTitle>Upload Signed Transaction</DialogTitle>
      <DialogContent>
        {error && renderErrorContent(error)}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <img src="/svgs/info-circle.svg" alt="info-circle" />
          <Typography variant="body2" color="warning.main">
            Time remaining: {formatTime(timeLeft)}{' '}
            {txType === 'loginViaExpiredTxnSigning' ? '(Expired)' : ''}
          </Typography>
        </Box>
        <CopySnippet
          snippetToCopy={renderSnippetContent(txType)?.snippetToCopy(
            currentNetwork,
            fileToDownload,
            requiredSigningKey,
          )}
          extraText={renderSnippetContent(txType)?.extraText}
        />
        <Typography variant="body2" sx={{ mb: 2 }}>
          Your unsigned transaction has been downloaded. You have {ETA} minutes
          to sign and submit it back to the platform before it expires.
        </Typography>
        {txHash && (
          <Typography variant="body2" sx={{ mb: 2, fontFamily: 'monospace' }}>
            Transaction Hash: {txHash?.slice(0, 10)}...
          </Typography>
        )}
        <Box sx={{ mb: 2 }}>
          <input
            type="file"
            accept=".txt, .signed"
            onChange={handleFileChange}
            ref={fileInputRef}
            style={{ display: 'none' }}
          />
          <Button
            variant="contained"
            handleClick={() => fileInputRef.current?.click()}
            className="mb-space-2 w-full text-white"
          >
            <img
              src="/svgs/download.svg"
              alt="upload"
              className="mr-space-2 rotate-180"
            />
            {signedTxFile
              ? signedTxFile.name
              : 'Choose Signed Transaction File'}
          </Button>
          {signedTxFile && (
            <Typography variant="caption" sx={{ display: 'block' }}>
              Selected file: {signedTxFile.name}
            </Typography>
          )}
        </Box>
        <Button
          variant="contained"
          handleClick={handleSubmitSignedTx}
          disabled={!signedTxFile || isLoading}
          className="w-full"
        >
          {isLoading ? <CircularProgress size={24} /> : 'Submit Signed Tx'}
        </Button>
      </DialogContent>
    </>
  );

  return (
    <ModalWrapper
      sx={{ zIndex: 9999, minWidth: '700px' }}
      onClose={isLoading || isPrepping ? undefined : handleClose}
    >
      {isPrepping
        ? renderPreppingContent()
        : step === 'initial'
          ? renderInitialContent()
          : step === 'message' && message
            ? renderMessageContent(message)
            : renderDownloadContent()}
      <DialogActions>
        <Button handleClick={handleClose} disabled={isLoading || isPrepping}>
          Cancel
        </Button>
      </DialogActions>
    </ModalWrapper>
  );
};

export default CardanoTxModal;
