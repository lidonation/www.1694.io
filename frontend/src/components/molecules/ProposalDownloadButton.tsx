'use client';
import { useRef, useState } from 'react';
import { useProposalTranslations } from '@/hooks/useProposalTranslations';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import axiosInstance from '@/services/axiosInstance';
import type { ProposalListQuery } from '@/services/requests/getActionsProposals';

export function ProposalDownloadButton({
  query,
  disabled = false,
}: {
  query: ProposalListQuery;
  disabled?: boolean;
}) {
  const t = useProposalTranslations();
  const inflight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const download = async () => {
    if (inflight.current) return;
    inflight.current = true;
    setPending(true);
    setError(false);
    const params = { ...query };
    delete params.page;
    try {
      const response = await axiosInstance.get('/actions-proposals/download', {
        params,
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'proposals.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(true);
    } finally {
      inflight.current = false;
      setPending(false);
    }
  };
  return (
    <div className="gap-space-2 flex flex-col [&_button]:min-h-11">
      <Button
        onClick={download}
        disabled={disabled}
        pending={pending}
        pendingLabel={t('preparing')}
        pendingAnnouncement={t('preparingAnnouncement')}
      >
        {t('download')}
      </Button>
      {error && (
        <Alert kind="danger" title={t('downloadError')}>
          {t('downloadRetry')}
        </Alert>
      )}
    </div>
  );
}
