import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BreedRow } from '../components/BreedRow';
import { FilterSheet } from '../components/FilterSheet';
import { SyncBanner } from '../components/SyncBanner';
import { countActiveFilters, type ListRow } from '../domain/filters';
import { useCatalog, useVisibleRows } from '../hooks/useCatalog';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useIsOnline, useSyncLifecycle } from '../hooks/useSyncLifecycle';
import type { BreedListProps } from '../navigation/types';
import { useFiltersStore } from '../state/filtersStore';
import { useSyncStore } from '../state/syncStore';
import { useTheme } from '../theme/theme';
import type { BreedFilters } from '../types/domain';

export function BreedListScreen({ navigation }: BreedListProps) {
  const t = useTheme();
  const { catalog, isLoading } = useCatalog();
  const { refresh } = useSyncLifecycle();
  const online = useIsOnline();
  const phase = useSyncStore(s => s.phase);
  const hydrated = useSyncStore(s => s.hydrated);

  const query = useFiltersStore(s => s.query);
  const setQuery = useFiltersStore(s => s.setQuery);
  const groupIds = useFiltersStore(s => s.groupIds);
  const sizeBands = useFiltersStore(s => s.sizeBands);
  const coatLengths = useFiltersStore(s => s.coatLengths);
  const hypoallergenic = useFiltersStore(s => s.hypoallergenic);
  const traitMins = useFiltersStore(s => s.traitMins);
  const reset = useFiltersStore(s => s.reset);

  // Debounce only the text; chip toggles apply instantly.
  const debouncedQuery = useDebouncedValue(query, 250);
  const filters = useMemo<BreedFilters>(
    () => ({ query: debouncedQuery, groupIds, sizeBands, coatLengths, hypoallergenic, traitMins }),
    [debouncedQuery, groupIds, sizeBands, coatLengths, hypoallergenic, traitMins],
  );
  const activeCount = countActiveFilters(filters);
  const { ids, rows, stickyIndices } = useVisibleRows(catalog, filters);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  const openBreed = useCallback(
    (id: string, name: string) => navigation.navigate('BreedDetail', { id, name }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: { item: ListRow }) => {
      if (item.kind === 'header') {
        return (
          <View style={[styles.header, { backgroundColor: t.bg, borderColor: t.border }]}>
            <Text
              accessibilityRole="header"
              style={[styles.headerText, { color: t.text }]}>
              {item.title}
            </Text>
            <Text style={[styles.headerCount, { color: t.textMuted }]}>{item.count}</Text>
          </View>
        );
      }
      const breed = catalog.breedsById[item.id];
      return breed ? <BreedRow item={breed} onPress={openBreed} /> : null;
    },
    [catalog, openBreed, t],
  );

  const hasData = catalog.breedIds.length > 0;
  const firstLoad = !hasData && (isLoading || !hydrated || phase === 'syncing');

  return (
    <View style={[styles.flex, { backgroundColor: t.bg }]}>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search breeds or other names"
          placeholderTextColor={t.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search breeds"
          testID="search-input"
          style={[styles.input, { backgroundColor: t.surface, color: t.text, borderColor: t.border }]}
        />
        <Pressable
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Filters${activeCount ? `, ${activeCount} active` : ''}`}
          testID="open-filters"
          style={[styles.filterBtn, { backgroundColor: activeCount ? t.primary : t.surface, borderColor: t.border }]}>
          <Text style={{ color: activeCount ? t.onPrimary : t.text, fontWeight: '600' }}>
            Filters{activeCount ? ` · ${activeCount}` : ''}
          </Text>
        </Pressable>
      </View>

      <SyncBanner onRetry={() => void onRefresh()} />

      {firstLoad ? (
        <View style={styles.center}>
          <ActivityIndicator color={t.primary} />
          <Text style={[styles.muted, { color: t.textMuted }]}>Loading breeds…</Text>
        </View>
      ) : !hasData ? (
        <View style={styles.center}>
          <Text style={[styles.emptyTitle, { color: t.text }]}>
            {online ? "Couldn't load breeds" : "You're offline"}
          </Text>
          <Text style={[styles.muted, { color: t.textMuted }]}>
            {online
              ? 'Check your connection and try again.'
              : 'Connect once to download the breed list. It then works offline.'}
          </Text>
          <Pressable onPress={() => void onRefresh()} accessibilityRole="button" style={[styles.btn, { backgroundColor: t.primary }]}>
            <Text style={{ color: t.onPrimary, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlashList
          data={rows}
          renderItem={renderItem}
          keyExtractor={r => r.key}
          getItemType={r => r.kind}
          stickyHeaderIndices={stickyIndices}
          onRefresh={() => void onRefresh()}
          refreshing={refreshing}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.emptyTitle, { color: t.text }]}>No breeds match</Text>
              <Pressable
                onPress={() => {
                  reset();
                  setQuery('');
                }}
                accessibilityRole="button"
                style={[styles.btn, { backgroundColor: t.primary }]}>
                <Text style={{ color: t.onPrimary, fontWeight: '700' }}>Clear search & filters</Text>
              </Pressable>
            </View>
          }
          testID="breed-list"
        />
      )}

      <FilterSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        catalog={catalog}
        resultCount={ids.length}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  searchRow: { flexDirection: 'row', padding: 10, gap: 8 },
  input: { flex: 1, height: 42, borderRadius: 10, paddingHorizontal: 12, borderWidth: 1, fontSize: 15 },
  filterBtn: { height: 42, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
  header: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  headerCount: { fontSize: 12 },
  listPad: { paddingBottom: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  muted: { fontSize: 14, textAlign: 'center' },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, marginTop: 6 },
});

