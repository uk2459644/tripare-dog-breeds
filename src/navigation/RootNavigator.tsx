import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { BreedDetailScreen } from '../screens/BreedDetailScreen';
import { BreedListScreen } from '../screens/BreedListScreen';
import { useTheme } from '../theme/theme';
import type { BreedDetailProps, BreedListProps, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const ListFeature = (p: BreedListProps) => (
  <ErrorBoundary feature="The breed list">
    <BreedListScreen {...p} />
  </ErrorBoundary>
);
const DetailFeature = (p: BreedDetailProps) => (
  // Keyed by id: navigating to another breed resets a crashed boundary.
  <ErrorBoundary key={p.route.params.id} feature="Breed details">
    <BreedDetailScreen {...p} />
  </ErrorBoundary>
);

export function RootNavigator() {
  const t = useTheme();
  const base = t.dark ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer
      theme={{
        ...base,
        colors: { ...base.colors, background: t.bg, card: t.surface, text: t.text, border: t.border, primary: t.primary },
      }}>
      <Stack.Navigator>
        <Stack.Screen name="BreedList" component={ListFeature} options={{ title: 'Dog Breeds' }} />
        <Stack.Screen name="BreedDetail" component={DetailFeature} options={({ route }) => ({ title: route.params.name })} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
