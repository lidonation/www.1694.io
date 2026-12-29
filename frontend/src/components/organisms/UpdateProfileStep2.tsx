'use client';
import React, { useEffect, useState } from 'react';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import ProfileSubmitArea from '../atoms/ProfileSubmitArea';
import { Box, Typography } from '@mui/material';
import {
  compareDRepIDs,
  convertDrepPhraseToCIP105,
  convertString,
} from '@/lib';
import WalletConnectButton from '../molecules/WalletConnectButton';
import CopyToClipboard from '../atoms/CopyToClipboard';
import { useClaimProof } from '@/hooks/useClaimProof';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';
import type { ClaimProof } from '@/services/requests/claimProof';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { profileRequestMessage } from '@/services/profileRequestMessage';

const FormSchema = z.object({
  verificationSignature: z.string().optional(),
  verificationKey: z.string().optional(),
});

type InputType = z.infer<typeof FormSchema>;

const UpdateProfileStep2 = () => {
  const { handleSubmit, setValue } = useForm<InputType>({
    resolver: zodResolver(FormSchema),
  });
  const [savedDRepId, setSavedDRepId] = useState<number | null>(null);
  const [signatures, setSignatures] = useState({
    current: { signature: null, key: null },
    verification: { signature: null, key: null },
  });
  const { addChangesSavedAlert, addErrorAlert, addSuccessAlert } =
    useGlobalNotifications();
  const queryClient = useQueryClient();
  const getClaimProof = useClaimProof();
  const newDRepMutation = usePostNewDrepMutation();
  const {
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32, isCurrentOwnerOfDRepToClaim },
      dRepProfilesClaimed,
    },
    wallet: { isConnected, address, isConnecting },
    setUserInfo,
  } = useWallet();
  const { openModal } = useModals();
  const hasClaimedProfile = dRepProfilesClaimed.find((profile) =>
    compareDRepIDs(profile.claimedDRepBech32, dRepIDToClaimBech32),
  );
  /** Claims the profile once, proving the DRep key on a fresh server challenge. */
  const handleCheck = async () => {
    if (isCurrentOwnerOfDRepToClaim || hasClaimedProfile || savedDRepId)
      return true;
    let proof: ClaimProof;
    try {
      proof = await getClaimProof(
        convertDrepPhraseToCIP105(dRepIDToClaimBech32),
        true,
      );
    } catch (error) {
      // An expired challenge or a rejected signature carries the server's reason.
      addErrorAlert(
        profileRequestMessage(
          error,
          'The signature does not match the drep you are trying to claim',
        ),
        false,
        20000,
      );
      return false;
    }
    try {
      await createProfile(proof);
      return true;
    } catch (error) {
      addErrorAlert(
        profileRequestMessage(
          error,
          'An error occurred while creating your profile',
        ),
      );
      return false;
    }
  };

  const createProfile = async (proof: ClaimProof) => {
    const { insertedDrep } = await newDRepMutation.mutateAsync({
      claim: {
        drep_bech32: convertDrepPhraseToCIP105(dRepIDToClaimBech32),
        claimProof: proof,
      },
    });
    setSavedDRepId(insertedDrep.raw[0].id);
    // Ownership now exists on the server; later steps read the claimed list.
    void queryClient.invalidateQueries({
      queryKey: [QUERY_KEYS.getVoterClaimedProfilesKey],
    });
    setValue('verificationSignature', proof.signature);
    setValue('verificationKey', proof.key);
    setSignatures((prev) => ({
      ...prev,
      verification: { signature: proof.signature, key: proof.key },
    }));
    addSuccessAlert('Profile created successfully');
  };

  const saveProfile: SubmitHandler<InputType> = async () => {
    if (!(await handleCheck())) return;
    await queryClient.invalidateQueries({
      queryKey: [QUERY_KEYS.getVoterClaimedProfilesKey],
    });
    addChangesSavedAlert();
  };

  // Load an existing claim's signature into local state once per claim.
  const [syncedClaim, setSyncedClaim] = useState(null);
  if (hasClaimedProfile && hasClaimedProfile !== syncedClaim) {
    setSyncedClaim(hasClaimedProfile);
    const saved = {
      signature: hasClaimedProfile.voterSignature,
      key: hasClaimedProfile.voterSignatureKey,
    };
    if (hasClaimedProfile.voterSignatureType === 'drep')
      setSignatures((prev) => ({ ...prev, verification: saved }));
    else if (hasClaimedProfile.voterSignatureType === 'signer')
      setSignatures((prev) => ({ ...prev, current: saved }));
  }

  useEffect(() => {
    if (hasClaimedProfile) {
      if (hasClaimedProfile.voterSignatureType === 'drep') {
        setValue('verificationSignature', hasClaimedProfile.voterSignature);
        setValue('verificationKey', hasClaimedProfile.voterSignatureKey);
      }
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.SIGNATURES]: 'update',
        },
      });
    } else {
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.SIGNATURES]: 'active',
        },
      });
    }

    return () => {
      if (hasClaimedProfile) {
        setUserInfo({
          dRepClaimProgress: {
            [ProfileWorkflowStepKey.SIGNATURES]: 'success',
          },
        });
      } else {
        setUserInfo({
          dRepClaimProgress: {
            [ProfileWorkflowStepKey.SIGNATURES]: 'pending',
          },
        });
      }
    };
  }, [dRepProfilesClaimed, dRepIDToClaimBech32]);

  const onError = (err) => {
    console.log(err);
  };

  return (
    <div className="gap-space-5 px-space-7 py-space-5 flex w-full flex-col">
      <div className="gap-space-5 flex flex-col">
        <Typography variant="h1" className="font-bold text-zinc-800">
          Your Signatures
        </Typography>
        {dRepIDToClaimBech32 && (
          <div className="gap-space-1 flex flex-row flex-wrap lg:flex-nowrap">
            <CopyToClipboard
              text={dRepIDToClaimBech32}
              textStyles="w-full break-words text-slate-500 lg:w-fit"
            >
              <img src="/svgs/copy.svg" alt="copy" />
            </CopyToClipboard>
          </div>
        )}
        <Typography variant="body1" component="p" sx={{ mb: 2 }}>
          Signatures below will be able to login and manage this profile. <br />
          Support for additional signatures coming soon.
        </Typography>
      </div>
      <Box>
        <Typography variant="h6">Signatures</Typography>
      </Box>
      <form id="profile_form" onSubmit={handleSubmit(saveProfile, onError)}>
        <div className="gap-space-1 flex flex-col">
          {!isConnected ? (
            <WalletConnectButton
              test_name={'component'}
              isConnecting={isConnecting}
              handleConnect={() => {
                openModal(ModalType.LOGIN);
              }}
            />
          ) : (
            <>
              {!signatures.current.signature &&
              !signatures.verification.signature ? (
                <div className="flex flex-col items-center justify-center">
                  {/* <LoginButton isHardware={isHardware} /> */}
                </div>
              ) : (
                <Box className="gap-space-3 flex flex-col">
                  {signatures.current.signature && (
                    <Box className="pb-space-2 border-b border-gray-200">
                      <Typography variant="body2" color="textSecondary">
                        Current Signature:{' '}
                        {convertString(signatures.current.signature, false)}
                      </Typography>
                      <Typography variant="body2" color="textSecondary">
                        Wallet: {address && convertString(address, false)}
                      </Typography>
                    </Box>
                  )}
                  {signatures.verification.signature && (
                    <Box className="pb-space-2 border-b border-gray-200">
                      <Typography variant="body2" color="textSecondary">
                        Verification Signature:{' '}
                        {convertString(
                          signatures.verification.signature,
                          false,
                        )}
                      </Typography>
                      <Typography variant="body2" color="textSecondary">
                        Wallet: {address && convertString(address, false)}
                      </Typography>
                    </Box>
                  )}
                </Box>
              )}
            </>
          )}
        </div>
        <ProfileSubmitArea
          isUpdate
          preNavigationCheck={async () => {
            return await handleCheck();
          }}
        />
      </form>
    </div>
  );
};

export default UpdateProfileStep2;
