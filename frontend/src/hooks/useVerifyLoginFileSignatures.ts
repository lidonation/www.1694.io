'use client';
import {
  verifyLoginFileSigs,
  VerifyLoginFileSigsPayloadRequest,
} from '@/services/requests/verifyLoginFileSigs';
import { useMutation } from '@tanstack/react-query';

export const useVerifyLoginFileSignatures = () => {
  const {
    data,
    isPending: isLoading,
    isError,
    mutateAsync,
  } = useMutation({
    mutationFn: async ({
      signature,
      vkey,
    }: VerifyLoginFileSigsPayloadRequest) => {
      return await verifyLoginFileSigs({
        signature,
        vkey,
      });
    },
  });

  return {
    isVerifying: isLoading,
    isError,
    loginVerification: data,
    verifyLoginFileSigs: mutateAsync,
  };
};
