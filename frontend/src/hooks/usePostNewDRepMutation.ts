'use client';
import { drepInput } from '@/models/drep';
import { postNewDRep } from '@/services/requests/postAddDRep';
import { useMutation } from '@tanstack/react-query';

export const usePostNewDrepMutation = () => {
  return useMutation({
    mutationFn: ({ drep }: { drep: drepInput }) => postNewDRep(drep),
  });
};
