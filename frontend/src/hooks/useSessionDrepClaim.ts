'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useTranslations } from 'next-intl';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { profileLookupId } from '@/lib/profileRoute';
import axiosInstance from '@/services/axiosInstance';

const statusKey = ['session-drep-claim'] as const;

export function useSessionDrepClaim(enabled = true, profileId?: string) {
  const { data: role } = useGovernanceSession(enabled);
  const drepId =
    role?.role === 'drep' ? profileLookupId(role.credential) : null;
  const matches = Boolean(
    drepId &&
    (profileId === undefined || profileLookupId(profileId) === drepId),
  );
  const status = useQuery({
    queryKey: [...statusKey, drepId, role?.expiresAt],
    queryFn: async ({ signal }) =>
      (
        await axiosInstance.get<{ drepId: string; claimed: boolean }>(
          '/dreps/session-claim',
          { signal },
        )
      ).data,
    enabled: enabled && matches,
    retry: false,
  });
  const canClaim =
    enabled &&
    matches &&
    status.data?.drepId === drepId &&
    !status.isError &&
    status.data?.claimed === false;
  return { matches, canClaim, drepId };
}

export function useCompleteDrepClaim() {
  const client = useQueryClient();
  const t = useTranslations('claimEntry');
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();
  return useMutation({
    mutationFn: async (target: string) => {
      await axiosInstance.post('/dreps/session-claim', { drepId: target });
    },
    onSuccess: (_, drepId) => {
      client.setQueriesData(
        { queryKey: [...statusKey, drepId] },
        { drepId, claimed: true },
      );
      void client.invalidateQueries({ queryKey: statusKey });
      void client.invalidateQueries({
        queryKey: [QUERY_KEYS.getVoterClaimedProfilesKey],
      });
      void client.invalidateQueries({
        queryKey: ['voting-center', 'menu-roles'],
      });
      addSuccessAlert(t('claimed'), true, 6000);
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        void client.invalidateQueries({ queryKey: statusKey });
        addErrorAlert(t('linkConflict'), true, 6000);
      } else addErrorAlert(t('linkFailed'), true, 6000);
    },
  });
}
