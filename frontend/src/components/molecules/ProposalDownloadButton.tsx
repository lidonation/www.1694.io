'use client';
import { useState } from 'react';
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
  const [error, setError] = useState(false);
  const download = async () => {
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
    }
  };
  return (
    <div className="gap-space-2 flex flex-col">
      <Button
        onClick={download}
        disabled={disabled}
        pendingLabel="Preparing download…"
        pendingAnnouncement="Preparing download"
      >
        Download Proposals (CSV)
      </Button>
      {error && (
        <Alert kind="danger" title="Download unavailable">
          Please try the download again.
        </Alert>
      )}
    </div>
  );
}
