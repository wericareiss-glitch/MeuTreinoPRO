import { useEffect, useState } from 'react';
import { subscribeToAppResume } from '../utils/appLifecycle';

interface NetworkConnectionLike {
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const syncOnlineStatus = () => {
      if (typeof navigator !== 'undefined') {
        setIsOnline(navigator.onLine);
      }
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubscribeResume = subscribeToAppResume(syncOnlineStatus);

    const connection = (navigator as Navigator & { connection?: NetworkConnectionLike }).connection;
    connection?.addEventListener?.('change', syncOnlineStatus);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribeResume();
      connection?.removeEventListener?.('change', syncOnlineStatus);
    };
  }, []);

  return isOnline;
}
