'use client';
import {
  verifyWitnessSet,
  WitnessSetPayloadRequest,
} from '@/services/requests/verifyWitnessSet';
import { useMutation } from '@tanstack/react-query';

export const useVerifyTransactionWitness = () => {
  const {
    data,
    isPending: isLoading,
    isError,
    mutateAsync,
  } = useMutation({
    mutationFn: async ({ witnessSet, address }: WitnessSetPayloadRequest) => {
      return await verifyWitnessSet({
        witnessSet,
        address,
      });
    },
  });

  return {
    isWitnessVerifying: isLoading,
    isError,
    witnessVerification: data,
    verifyWitness: mutateAsync,
  };
};
