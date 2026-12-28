'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { whenIdle } from '@/lib/whenIdle';
import type {
  GlobalMessage,
  NotificationSnackbar,
} from './NotificationSnackbar';
import { loadNotificationSnackbar } from './loadNotificationSnackbar';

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

interface State {
  open: boolean;
  /** On screen long enough to read, so the next message may replace it. */
  shown: boolean;
  messageInfo?: GlobalMessage;
}

const GlobalNotificationContext = createContext<GlobalNotificationContext>(
  {} as GlobalNotificationContext,
);
GlobalNotificationContext.displayName = 'GlobalNotificationContext';

const DEFAULT_AUTO_HIDE_DURATION = 2000;
const defaultState: State = {
  open: false,
  shown: false,
  messageInfo: undefined,
};

function GlobalNotificationsProvider({ children }: ProviderProps) {
  const [notifsPack, setNotifsPack] = useState<readonly GlobalMessage[]>([]);
  const [{ messageInfo, open, shown }, setState] = useState(defaultState);
  const [view, setView] = useState<{ Snackbar: typeof NotificationSnackbar }>();
  const queued = notifsPack.length;
  // Loaded ahead of the first message, which may report a lost connection.
  // A failed load is tried again with the next message.
  useEffect(() => {
    if (view) return;
    const load = () =>
      void loadNotificationSnackbar().then(
        ({ NotificationSnackbar: Snackbar }) => setView({ Snackbar }),
        () => {},
      );
    if (!queued) return whenIdle(load);
    load();
  }, [view, queued]);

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
          pending: true,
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
  // condition false, so this settles in one extra render). Messages wait for the
  // snackbar: one closed before it was shown would never exit and free the queue.
  if (view && notifsPack.length && !messageInfo) {
    // Set a new snack when we don't have an active one
    setState({ open: true, shown: false, messageInfo: notifsPack[0] });
    setNotifsPack(notifsPack.slice(1));
  } else if (notifsPack.length && messageInfo && open && shown) {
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

  const handleShown = useCallback(
    () => setState((prev) => ({ ...prev, shown: true })),
    [],
  );

  const handleExited = () => {
    setState((prev) => ({ ...prev, messageInfo: undefined }));
  };

  return (
    <GlobalNotificationContext.Provider value={value}>
      {children}
      {view && messageInfo && (
        <view.Snackbar
          key={messageInfo.key}
          open={open}
          message={messageInfo}
          onClose={handleClose}
          onShown={handleShown}
          onExited={handleExited}
        />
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
