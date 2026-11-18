'use client';

import {
  verifySignatures,
  VerifySignaturesPayloadRequest,
} from '@/services/requests/verifySignatures';
import { useMutation } from '@tanstack/react-query';

export const useVerifySignatures = () => {
  const {
    data,
    isPending: isLoading,
    isError,
    mutateAsync,
  } = useMutation({
    mutationFn: async ({
      address,
      signatures,
    }: VerifySignaturesPayloadRequest) => {
      return await verifySignatures({
        address,
        signatures,
      });
    },
  });

  return {
    isVerifying: isLoading,
    isError,
    verificationResult: data,
    verifySignatures: mutateAsync,
  };
};
