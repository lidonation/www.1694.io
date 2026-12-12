'use client';
import { useQuery } from '@tanstack/react-query';
import { getUserNotifications } from '@/services/requests/getUserNotifications';

export const useGetUserNotificationQuery = ({
  recipientId,
}: {
  recipientId: string;
}) => {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications', recipientId],
    queryFn: async () => await getUserNotifications({ recipientId }),
    enabled: !!recipientId,
  });

  return { notifications: data, loading: isLoading, isError, refetch };
};
