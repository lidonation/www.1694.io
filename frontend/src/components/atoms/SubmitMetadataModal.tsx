'use client';
import { profileRequestMessage } from '@/services/profileRequestMessage';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import React, { useState, useEffect, useRef } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ModalWrapper } from './modal/ModalWrapper';
import Button from './Button';
import { downloadJson } from '@/lib/jsonutils';
import { postMetadata } from '@/services/requests/postMetadata';
import {
  IPFSResponse,
  MetadataSaveResponse,
  SubmitMetadataExtra,
  SubmitMetadataType,
} from '../../../types/commonTypes';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { CircularProgress, Tabs, Tab } from '@mui/material';
import { urls } from '@/constants';
import { sha256 } from '@/lib';
import Image from 'next/image';
import {
  metadataDocumentHash,
  withProfileImage,
} from '@/lib/profileMetadataMerge';
import { buildProfileDocument } from '@/lib/metadataProcessor';
import { postAddAttachmentToIPFS } from '@/services/requests/postAttachmentToIPFS';
import { postAddMetadataAttachment } from '@/services/requests/postAddMetadataAttachment';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../../types/auth';
import { getRelatedPaymentAddrFromStakeAddr } from '@/services/requests/getRelatedPaymentAddrFromStakeAddr';
interface SubmitMetadataModalProps {
  onClose: () => void;
  onSuccessfulSubmit: (resultHash?: string) => void;
  data?: {
    jsonld: any;
    jsonHash: string;
  };
  metadataType?: SubmitMetadataType;
  extraData?: SubmitMetadataExtra;
  /** The DRep whose draft a `drepUpdate` publishes. */
  drepId?: string | null;
  reviewTitle?: string;
}

const SubmitMetadataModal = ({
  onClose,
  onSuccessfulSubmit,
  data,
  metadataType,
  extraData,
  drepId,
  reviewTitle,
}: SubmitMetadataModalProps) => {
  const isProfileUpdate = metadataType === 'drepUpdate';
  const draft = useProfileDraft(isProfileUpdate ? drepId : null);
  const stored = draft.draft;
  const uploadedPicture = useRef<{
    '@type': 'ImageObject';
    contentUrl: string;
    sha256: string;
  }>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const {
    activeWallet,
    user: {
      dRepClaimInfo: {
        isCurrentlyClaiming,
        isCurrentOwnerOfDRepToClaim,
        dRepIDToClaimBech32,
        dRepEntityToClaim,
      },
      dRepProfilesClaimed,
    },
    wallet: { addressBech32 },
    buildDRepUpdateCert,
    signAndSubmitTransaction,
    buildVote,
  } = useWallet();
  const [isValidatingSubmission, setIsValidatingSubmission] = useState(false);
  const [activeTab, setActiveTab] = useState('selfHost');
  const [jsonld, setJsonld] = useState<any>(null);
  const [jsonHash, setJsonHash] = useState(null);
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

  useEffect(() => {
    let current = true;
    const initiateMetadata = async () => {
      if (!isProfileUpdate) {
        setJsonld(data?.jsonld);
        setJsonHash(data?.jsonHash);
        return;
      }
      // A new picture is uploaded only by the explicit action below.
      if (!stored || stored.image) return;
      if (data) {
        setJsonld(data.jsonld);
        setJsonHash(data.jsonHash);
        return;
      }
      const document = await buildProfileDocument(
        stored.values,
        stored.sourceDocument,
      );
      if (!current) return;
      setJsonld(document.jsonld);
      setJsonHash(document.jsonHash);
    };
    initiateMetadata().catch(() => {
      if (current) addErrorAlert('Unable to prepare metadata');
    });
    return () => {
      current = false;
    };
  }, [data, isProfileUpdate, stored, addErrorAlert]);

  const uploadPictureAndPrepare = async () => {
    if (!stored?.image || isPreparing) return;
    setIsPreparing(true);
    try {
      if (!uploadedPicture.current) {
        const attachment = new FormData();
        attachment.append('attachment', stored.image, 'profile-image');
        const { ipfs_hash }: IPFSResponse = await postAddAttachmentToIPFS({
          attachment,
        });
        // CIP-119 images are schema.org ImageObjects.
        uploadedPicture.current = {
          '@type': 'ImageObject',
          contentUrl: `${urls.ipfsGateway}/ipfs/${ipfs_hash}`,
          sha256: await sha256(stored.image as File),
        };
      }
      const values = { ...stored.values, image: uploadedPicture.current };
      const reviewedDocument = data
        ? withProfileImage(data.jsonld, uploadedPicture.current)
        : null;
      const document = reviewedDocument
        ? {
            jsonld: reviewedDocument,
            jsonHash: metadataDocumentHash(reviewedDocument),
          }
        : await buildProfileDocument(values, stored.sourceDocument);
      setJsonld(document.jsonld);
      setJsonHash(document.jsonHash);
      // Review owns its snapshot; hosting must not replace that draft mid-flow.
      if (!data)
        await draft.save({
          values,
          sourceDocument: stored.sourceDocument,
          baseHash: stored.baseHash,
        });
    } catch (error) {
      addErrorAlert(
        profileRequestMessage(error, 'The picture could not be uploaded.'),
      );
    } finally {
      setIsPreparing(false);
    }
  };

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
        case 'drepUpdate':
          return await buildDRepUpdateCert(
            drepId ?? dRepIDToClaimBech32,
            metadataUrl,
            metadataUrlHash,
          );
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
      if (isProfileUpdate && (!jsonld || !jsonHash)) {
        addErrorAlert('The metadata file is not prepared yet');
        return;
      }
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

  const renderPicturePreparation = () => (
    <div className="flex flex-col gap-4">
      <p>
        You chose a new picture. 1694.io uploads it to IPFS before your metadata
        file is prepared, whichever hosting you choose. A file on IPFS can stay
        available even if you discard this draft.
      </p>
      <Button handleClick={uploadPictureAndPrepare} disabled={isPreparing}>
        {isPreparing ? (
          <CircularProgress size={20} color="inherit" className="text-white" />
        ) : (
          'Upload picture and prepare file'
        )}
      </Button>
    </div>
  );

  const modalContent = (
    <div className="flex flex-col gap-4">
      {!isProfileUpdate || jsonld ? (
        renderHostingChoices()
      ) : stored?.image ? (
        renderPicturePreparation()
      ) : draft.ready && !stored ? (
        <p role="status">No changes to publish.</p>
      ) : (
        <CircularProgress size={20} />
      )}
    </div>
  );

  if (reviewTitle)
    return (
      <Modal
        open
        title={reviewTitle}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        {modalContent}
      </Modal>
    );
  return (
    <ModalWrapper onClose={onClose} variant="modal">
      {modalContent}
    </ModalWrapper>
  );
};

export default SubmitMetadataModal;
