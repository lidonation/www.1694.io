'use client';
import { postSubmitTx } from '@/services/requests/postSubmitTx';
import { useMutation } from '@tanstack/react-query';

export const usePostSubmitTransaction = () => {
  return useMutation({
    mutationFn: ({ tx }: { tx: string }) => postSubmitTx(tx),
  });
};
