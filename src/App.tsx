import { QueryClientProvider } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from './components/ErrorBoundary';
import { openOpSqlite } from './db/opSqliteDriver';
import { createRnfsAdapter } from './imageCache/rnfsAdapter';
import { RootNavigator } from './navigation/RootNavigator';
import { createServices, ServicesProvider, type Services } from './services/services';
import { bindPlatformManagers } from './sync/queryClient';
import { useTheme } from './theme/theme';

export function App() {
  const t = useTheme();
  const [services, setServices] = useState<Services | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    const unbind = bindPlatformManagers();
    return unbind;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const driver = await openOpSqlite();
        const s = await createServices({ driver, fs: createRnfsAdapter() });
        if (!cancelled) setServices(s);
      } catch (e) {
        if (!cancelled) setFatal(e instanceof Error ? e.message : 'Failed to start');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
      {services ? (
        <ErrorBoundary feature="The app">
          <ServicesProvider services={services}>
            <QueryClientProvider client={services.queryClient}>
              <RootNavigator />
            </QueryClientProvider>
          </ServicesProvider>
        </ErrorBoundary>
      ) : (
        <View style={[styles.center, { backgroundColor: t.bg }]}>
          {fatal ? (
            <Text style={{ color: t.text }}>Couldn't open local storage: {fatal}</Text>
          ) : (
            <ActivityIndicator color={t.primary} />
          )}
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
