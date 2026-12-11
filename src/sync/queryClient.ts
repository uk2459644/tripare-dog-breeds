import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus } from 'react-native';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';

/**
 * Local-first: queries read SQLite, so they must keep working with no network
 * (`networkMode: 'always'`). Only the sync engine touches the network.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { networkMode: 'always', staleTime: Infinity, retry: false },
    },
  });
}

/** Wire RN's connectivity + foreground events into TanStack Query. Returns an unsubscribe. */
export function bindPlatformManagers(): () => void {
  onlineManager.setEventListener(setOnline =>
    NetInfo.addEventListener(state => {
      // isInternetReachable is null while unknown: treat as online and let requests fail naturally.
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }),
  );
  const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
    focusManager.setFocused(s === 'active');
  });
  return () => sub.remove();
}
