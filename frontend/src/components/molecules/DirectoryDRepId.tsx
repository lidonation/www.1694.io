'use client';

import { IconButton, Tooltip } from '@mui/material';
import { useTranslations } from 'next-intl';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { handleCopyText } from '@/lib';
import { shortenDRepId } from '@/lib/drepListIdentity';
import CopyToClipBoard from '../atoms/svgs/CopyToClipBoardIcon';

/** Kept separate so #295 can replace copy feedback without changing the list. */
export default function DirectoryDRepId({
  id,
  name,
}: {
  id: string;
  name?: string | null;
}) {
  const t = useTranslations('directory.list');
  const { addSuccessAlert } = useGlobalNotifications();
  return (
    <div className="text-text-secondary flex min-w-0 items-center gap-1">
      <span dir="ltr" className="type-caption min-w-0 font-mono">
        {shortenDRepId(id)}
      </span>
      <Tooltip title={t('copy')}>
        <IconButton
          aria-label={`${t('copy')}: ${name || id}`}
          size="small"
          className="text-text-secondary!"
          onClick={() => handleCopyText(id, addSuccessAlert)}
        >
          <CopyToClipBoard color="currentColor" width={18} height={18} />
        </IconButton>
      </Tooltip>
    </div>
  );
}
