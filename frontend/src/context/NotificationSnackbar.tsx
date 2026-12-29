'use client';

import { useEffect } from 'react';
import { Alert, CircularProgress, Snackbar } from '@mui/material';
import type { SnackbarOrigin } from '@mui/material/Snackbar';
import { useScreenDimension } from '@/hooks';
import type { SnackbarSeverity } from '@/models/snackbar';

export interface GlobalMessage {
  key: number;
  message: string;
  severity: SnackbarSeverity;
  autoHideDuration: number | null;
  /** Shows a spinner in place of the severity icon. */
  pending?: boolean;
}

/** A message is shown at least this long before the next one replaces it. */
const MIN_SHOWN_MS = 1000;

const defaultPosition = {
  vertical: 'bottom',
  horizontal: 'center',
} as SnackbarOrigin;

export function NotificationSnackbar({
  open,
  message,
  onClose,
  onShown,
  onExited,
}: {
  open: boolean;
  message: GlobalMessage;
  onClose: (event: React.SyntheticEvent | Event, reason?: string) => void;
  onShown: () => void;
  onExited: () => void;
}) {
  const { isMobile } = useScreenDimension();
  useEffect(() => {
    const timer = setTimeout(onShown, MIN_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [message, onShown]);
  return (
    <Snackbar
      open={open}
      autoHideDuration={message.autoHideDuration}
      onClose={onClose}
      anchorOrigin={defaultPosition}
      style={{ bottom: 8 }}
      slotProps={{ transition: { onExited } }}
    >
      <Alert
        data-testid={`alert-${message.severity}`}
        onClose={onClose}
        severity={message.severity}
        variant="filled"
        icon={message.pending ? <CircularProgress size={24} /> : undefined}
        style={{
          minWidth: isMobile ? '90%' : '30vw',
          backgroundColor:
            message.severity === 'success'
              ? 'var(--status-success)'
              : message.severity === 'error'
                ? 'var(--status-danger)'
                : 'var(--status-warning)',
          color: 'var(--action-on-primary)',
        }}
      >
        {message.message}
      </Alert>
    </Snackbar>
  );
}
