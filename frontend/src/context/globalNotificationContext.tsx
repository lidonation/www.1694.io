'use client';
import type { SnackbarOrigin } from '@mui/material/Snackbar';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Snackbar, Alert, CircularProgress } from '@mui/material';
import { SnackbarSeverity } from '@/models/snackbar';
import { useScreenDimension } from '@/hooks';

interface ProviderProps {
  children: React.ReactNode;
}

interface GlobalNotificationContext {
  addSuccessAlert: (
    message: string,
    autoHide?: boolean,
    autoHideDuration?: number,
  ) => void;
  addErrorAlert: (
    message: string,
    autoHide?: boolean,
    autoHideDuration?: number,
  ) => void;
  addWarningAlert: (
    message: string,
    autoHide?: boolean,
    autoHideDuration?: number,
  ) => void;
  addChangesSavedAlert: () => void;
  addPendingAlert: (
    message: string,
    autoHide?: boolean,
    autoHideDuration?: number,
  ) => void;
}

interface GlobalMessage {
  key: number;
  message: string;
  severity: SnackbarSeverity;
  autoHideDuration: number | null;
  iconOverride?: React.ReactNode;
}

interface State {
  open: boolean;
  messageInfo?: GlobalMessage;
}

const GlobalNotificationContext = createContext<GlobalNotificationContext>(
  {} as GlobalNotificationContext,
);
GlobalNotificationContext.displayName = 'GlobalNotificationContext';

const DEFAULT_AUTO_HIDE_DURATION = 2000;
const defaultState: State = {
  open: false,
  messageInfo: undefined,
};
const defaultPosition = {
  vertical: 'bottom',
  horizontal: 'center',
} as SnackbarOrigin;

function GlobalNotificationsProvider({ children }: ProviderProps) {
  const [notifsPack, setNotifsPack] = useState<readonly GlobalMessage[]>([]);
  const [{ messageInfo, open }, setState] = useState(defaultState);
  const { isMobile } = useScreenDimension();

  const addWarningAlert = useCallback(
    (
      message: string,
      autoHide = true,
      autoHideDuration = DEFAULT_AUTO_HIDE_DURATION,
    ) =>
      setNotifsPack((prev) => [
        ...prev,
        {
          message,
          autoHideDuration: autoHide ? autoHideDuration : null,
          severity: 'warning',
          key: new Date().getTime(),
        },
      ]),
    [],
  );

  const addSuccessAlert = useCallback(
    (
      message: string,
      autoHide = true,
      autoHideDuration = DEFAULT_AUTO_HIDE_DURATION,
    ) =>
      setNotifsPack((prev) => [
        ...prev,
        {
          message,
          autoHideDuration: autoHide ? autoHideDuration : null,
          severity: 'success',
          key: new Date().getTime(),
        },
      ]),
    [],
  );

  const addPendingAlert = useCallback(
    (
      message: string,
      autoHide = true,
      autoHideDuration = DEFAULT_AUTO_HIDE_DURATION,
    ) =>
      setNotifsPack((prev) => [
        ...prev,
        {
          message,
          autoHideDuration: autoHide ? autoHideDuration : null,
          severity: 'success',
          key: new Date().getTime(),
          iconOverride: <CircularProgress size={24} />,
        },
      ]),
    [],
  );

  const addErrorAlert = useCallback(
    (
      message: string,
      autoHide = true,
      autoHideDuration = DEFAULT_AUTO_HIDE_DURATION,
    ) =>
      setNotifsPack((prev) => [
        ...prev,
        {
          message,
          autoHideDuration: autoHide ? autoHideDuration : null,
          severity: 'error',
          key: new Date().getTime(),
        },
      ]),
    [],
  );

  const addChangesSavedAlert = useCallback(
    () => addSuccessAlert('Changes Saved!'),
    [addSuccessAlert],
  );

  const value = useMemo(
    () => ({
      addSuccessAlert,
      addErrorAlert,
      addChangesSavedAlert,
      addWarningAlert,
      addPendingAlert,
    }),
    [
      addSuccessAlert,
      addErrorAlert,
      addChangesSavedAlert,
      addWarningAlert,
      addPendingAlert,
    ],
  );

  // Advance the snackbar queue during render (each branch makes its own
  // condition false, so this settles in one extra render).
  if (notifsPack.length && !messageInfo) {
    // Set a new snack when we don't have an active one
    setState({ open: true, messageInfo: notifsPack[0] });
    setNotifsPack(notifsPack.slice(1));
  } else if (notifsPack.length && messageInfo && open) {
    // Close an active snack when a new one is added
    setState((prev) => ({ ...prev, open: false }));
  }

  const handleClose = (
    _event: React.SyntheticEvent | Event,
    reason?: string,
  ) => {
    if (reason === 'clickaway') {
      return;
    }
    setState((prev) => ({ ...prev, open: false }));
  };

  const handleExited = () => {
    setState((prev) => ({ ...prev, messageInfo: undefined }));
  };

  return (
    <GlobalNotificationContext.Provider value={value}>
      {children}
      {messageInfo && (
        <Snackbar
          key={messageInfo.key}
          open={open}
          autoHideDuration={messageInfo.autoHideDuration}
          onClose={handleClose}
          anchorOrigin={defaultPosition}
          sx={{ bottom: 8 }}
          slotProps={{ transition: { onExited: handleExited } }}
        >
          <Alert
            data-testid={`alert-${messageInfo.severity}`}
            onClose={handleClose}
            severity={messageInfo.severity}
            variant="filled"
            icon={messageInfo.iconOverride}
            sx={{
              minWidth: isMobile ? '90%' : '30vw',
              backgroundColor:
                messageInfo.severity === 'success'
                  ? '#62BC52'
                  : messageInfo.severity === 'error'
                    ? '#FF3333'
                    : '#DEA029',
            }}
          >
            {messageInfo.message}
          </Alert>
        </Snackbar>
      )}
    </GlobalNotificationContext.Provider>
  );
}

function useGlobalNotifications() {
  const context = useContext(GlobalNotificationContext);
  if (context === undefined) {
    throw new Error(
      'useGlobalNotifications must be used within a GlobalNotificationsProvider',
    );
  }
  return context;
}

export { GlobalNotificationsProvider, useGlobalNotifications };
