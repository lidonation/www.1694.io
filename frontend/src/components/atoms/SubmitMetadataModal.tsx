'use client';
import { ProfileHostingEntry } from '@/components/profile/ProfileHostingEntry';
import { profileRequestMessage } from '@/services/profileRequestMessage';
import React, { useState } from 'react';
import Image from 'next/image';
import { ModalWrapper } from './modal/ModalWrapper';
import Button from './Button';
import { downloadJson } from '@/lib/jsonutils';
import { postMetadata } from '@/services/requests/postMetadata';
import {
  MetadataSaveResponse,
  SubmitMetadataExtra,
  SubmitMetadataType,
} from '../../../types/commonTypes';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { CircularProgress, Tabs, Tab } from '@mui/material';
import { urls } from '@/constants';
import { postAddMetadataAttachment } from '@/services/requests/postAddMetadataAttachment';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../../types/auth';
import { getRelatedPaymentAddrFromStakeAddr } from '@/services/requests/getRelatedPaymentAddrFromStakeAddr';
interface LegacySubmitMetadataModalProps {
  reviewTitle?: string;
  onClose: () => void;
  onSuccessfulSubmit: (resultHash?: string) => void;
  data?: {
    jsonld: any;
    jsonHash: string;
  };
  metadataType?: Exclude<SubmitMetadataType, 'drepUpdate'>;
  extraData?: SubmitMetadataExtra;
}
/**
 * Profile updates hand off to the hosting page, which owns signing receipts
 * and draft retirement, so they take no success callback.
 */
type ProfileUpdateHandoffProps = Omit<
  LegacySubmitMetadataModalProps,
  'onSuccessfulSubmit' | 'metadataType'
> & {
  metadataType: 'drepUpdate';
  /** The DRep whose draft a `drepUpdate` publishes. */
  drepId?: string | null;
};
type SubmitMetadataModalProps =
  LegacySubmitMetadataModalProps | ProfileUpdateHandoffProps;

const LegacySubmitMetadataModal = ({
  onClose,
  onSuccessfulSubmit,
  data,
  metadataType,
  extraData,
}: LegacySubmitMetadataModalProps) => {
  const {
    activeWallet,
    user: {
      dRepClaimInfo: {
        isCurrentlyClaiming,
        isCurrentOwnerOfDRepToClaim,
        dRepEntityToClaim,
      },
      dRepProfilesClaimed,
    },
    wallet: { addressBech32 },
    signAndSubmitTransaction,
    buildVote,
  } = useWallet();
  const [isValidatingSubmission, setIsValidatingSubmission] = useState(false);
  const [activeTab, setActiveTab] = useState('selfHost');
  const jsonld = data?.jsonld;
  const jsonHash = data?.jsonHash;
  const { addErrorAlert, addSuccessAlert } = useGlobalNotifications();
  const [metadataUrl, setMetadataUrl] = useState('');
  const [isSubmittingToIPFS, setIsSubmittingToIPFS] = useState(false);
  const isHotWallet = activeWallet === AuthMethod.HOT_WALLET;
  const isDirectOwner =
    isCurrentlyClaiming === 'yes'
      ? !!isCurrentOwnerOfDRepToClaim && isHotWallet
      : extraData?.voteUpdate
        ? !!extraData.voteUpdate.isOwner && isHotWallet
        : isHotWallet;

  const downloadJsonFile = () => {
    if (jsonld) {
      downloadJson(jsonld, 'metadata');
    } else {
      addErrorAlert('Unable to download metadata');
    }
  };

  const handleValidation = async () => {
    try {
      if (metadataUrl) {
        setIsValidatingSubmission(true);
        setMetadataUrl(metadataUrl);
        const { status, valid } = await postMetadata({
          hash: jsonHash,
          url: metadataUrl,
        });
        if (status) {
          setIsValidatingSubmission(false);
          throw new Error(status);
        }
        setIsValidatingSubmission(false);
        if (valid && metadataUrl) {
          addSuccessAlert('Metadata Valid');
        }
      } else {
        setIsValidatingSubmission(false);
        setMetadataUrl('');
      }
    } catch (error) {
      setIsValidatingSubmission(false);
      console.log(error);
      throw new Error(error);
    }
  };

  const buildActionCert = async ({
    metadataUrl,
    metadataUrlHash,
  }: {
    metadataUrl: string;
    metadataUrlHash: string;
  }) => {
    try {
      switch (metadataType) {
        case 'voteUpdate':
          const { vote, voteTxHash, voteTxIndex, voterId } =
            extraData?.voteUpdate;
          return await buildVote(
            vote,
            voteTxHash,
            voteTxIndex,
            voterId,
            metadataUrl,
            metadataUrlHash,
          );
        default:
          return null;
      }
    } catch (error) {
      console.log(error);
      throw new Error(error);
    }
  };

  const getAddressToDeriveUtxosFrom = async () => {
    if (isCurrentlyClaiming === 'yes') {
      switch (true) {
        //claiming own drep via login file
        case isCurrentOwnerOfDRepToClaim &&
          activeWallet !== AuthMethod.HOT_WALLET:
          return addressBech32;
        //assumed to claim drep via hot wallet or login file
        case !isCurrentOwnerOfDRepToClaim &&
          activeWallet === AuthMethod.HOT_WALLET:
        case !isCurrentOwnerOfDRepToClaim &&
          activeWallet === AuthMethod.CARDANO_SIGNER:
          return dRepEntityToClaim?.reg_address;
        default:
          //use address from state
          return null;
      }
    } else if (extraData?.voteUpdate) {
      const relatedStakeAddr = dRepProfilesClaimed.find(
        (profile) => profile.claimedDRepBech32 === extraData.voteUpdate.voterId,
      )?.voterStakeKey;
      const relatedAddresses =
        await getRelatedPaymentAddrFromStakeAddr(relatedStakeAddr);
      return relatedAddresses?.[0];
    }
  };

  const postSaveMetadata = async () => {
    try {
      setIsSubmittingToIPFS(true);
      //upload metadata to db
      const { content } = (await postAddMetadataAttachment({
        metadata: jsonld,
      })) as MetadataSaveResponse;
      if (!content) {
        console.log('Error saving metadata, hash not received');
        throw new Error('Error saving metadata');
      }
      if (!urls.ipfsGateway) {
        console.log('IPFS Gateway not available in environment');
        throw new Error('Error occured while saving metadata');
      }
      const hostedUrl = `${urls.ipfsGateway}/ipfs/${content}`;
      setIsSubmittingToIPFS(false);
      return hostedUrl;
    } catch (error) {
      console.log(error);
      setIsSubmittingToIPFS(false);
      throw error;
    }
  };

  const onSubmit = async () => {
    try {
      let currentHostedUrl = metadataUrl;
      if (activeTab === 'hostForMeOnIPFS') {
        currentHostedUrl = await postSaveMetadata();
      }
      if (activeTab === 'selfHost') {
        if (!metadataUrl) {
          addErrorAlert('Please enter a valid url');
          return;
        }
        await handleValidation();
      }
      const actionCert = await buildActionCert({
        metadataUrl: currentHostedUrl,
        metadataUrlHash: jsonHash,
      });
      onClose();
      const res = await signAndSubmitTransaction(
        'submitMetadataTxn',
        actionCert,
        {
          disableSigning: !isDirectOwner,
          disableDownload: activeWallet === AuthMethod.HOT_WALLET,
          deriveUtxosFrom: await getAddressToDeriveUtxosFrom(),
        },
      );
      onSuccessfulSubmit(res.resultHash);
    } catch (error) {
      console.log(error);
      addErrorAlert(profileRequestMessage(error, String(error)));
    }
  };

  const renderSelfHostContent = () => (
    <div className="flex flex-col gap-4">
      <div className="flex flex-row items-center justify-between gap-2">
        <p>Download your metadata</p>
        <Button handleClick={downloadJsonFile}>
          <Image
            src="/svgs/download.svg"
            alt="download"
            width={20}
            height={20}
          />
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm">
          Host it on a platform of your choice, preferrably long term storage
          like IPFS, then paste the URL here:
        </p>
        <div className="flex items-center gap-2">
          <div className="flex w-[80%] flex-col gap-1">
            <input
              type="text"
              value={metadataUrl}
              onChange={(e) => setMetadataUrl(e.target.value)}
              placeholder="Metadata URL"
              className="w-full rounded border p-2"
            />
            {isValidatingSubmission && (
              <div className="mt-2 w-full">
                <CircularProgress size={20} />
              </div>
            )}
          </div>
          <div className="w-[20%]">
            <Button handleClick={onSubmit}>Submit</Button>
          </div>
        </div>
      </div>
    </div>
  );

  const renderHostForMeOnIPFSContent = () => (
    <div className="flex flex-col gap-4">
      <p>
        This is the final step. We&apos;ll host the metadata for you in IPFS.
      </p>
      <Button handleClick={onSubmit}>
        {' '}
        {isSubmittingToIPFS ? (
          <CircularProgress size={20} color="inherit" className="text-white" />
        ) : (
          'Submit'
        )}
      </Button>
    </div>
  );

  const renderHostingChoices = () => (
    <>
      <Tabs
        value={activeTab}
        onChange={(_, newValue) => setActiveTab(newValue)}
        centered
      >
        <Tab label="Self Host" value="selfHost" />
        <Tab label="Host on IPFS" value="hostForMeOnIPFS" />
      </Tabs>
      {activeTab === 'selfHost'
        ? renderSelfHostContent()
        : renderHostForMeOnIPFSContent()}
    </>
  );

  const modalContent = (
    <div className="flex flex-col gap-4">{renderHostingChoices()}</div>
  );

  return (
    <ModalWrapper onClose={onClose} variant="modal">
      {modalContent}
    </ModalWrapper>
  );
};

export default function SubmitMetadataModal(props: SubmitMetadataModalProps) {
  return props.metadataType === 'drepUpdate' ? (
    <ProfileHostingEntry />
  ) : (
    <LegacySubmitMetadataModal {...props} />
  );
}
