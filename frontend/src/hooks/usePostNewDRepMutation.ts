'use client';
import { postNewDRep } from '@/services/requests/postAddDRep';
import type { ClaimDrepRequest } from '@/services/requests/claimProof';
import { useMutation } from '@tanstack/react-query';

export const usePostNewDrepMutation = () => {
  return useMutation({
    mutationFn: ({ claim }: { claim: ClaimDrepRequest }) => postNewDRep(claim),
  });
};
