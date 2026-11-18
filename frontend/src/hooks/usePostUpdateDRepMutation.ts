'use client';
import { drepInput } from '@/models/drep';
import { postUpdateDRep } from '@/services/requests/postUpdateDRep';
import { useMutation } from '@tanstack/react-query';

export const usePostUpdateDrepMutation = () => {
  return useMutation({
    mutationFn: ({ drepId, drep }: { drepId: number; drep: drepInput }) =>
      postUpdateDRep(drepId, drep),
  });
};
