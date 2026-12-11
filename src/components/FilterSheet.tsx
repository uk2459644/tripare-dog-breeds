import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFiltersStore } from '../state/filtersStore';
import { useTheme } from '../theme/theme';
import {
  COAT_LENGTHS,
  type Catalog,
  type HypoallergenicFilter,
  SIZE_BANDS,
  THRESHOLD_TRAITS,
  type ThresholdTrait,
} from '../types/domain';

const TRAIT_LABEL: Record<ThresholdTrait, string> = {
  good_with_children: 'Good with children',
  good_with_dogs: 'Good with dogs',
  good_with_strangers: 'Good with strangers',
  trainability: 'Trainability',
  apartment_friendly: 'Apartment friendly',
};

interface Props {
  visible: boolean;
  onClose: () => void;
  catalog: Catalog;
  resultCount: number;
}

export function FilterSheet({ visible, onClose, catalog, resultCount }: Props) {
  const t = useTheme();
  const f = useFiltersStore();

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.flex, { backgroundColor: t.bg }]}>
        <View style={[styles.header, { borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.text }]} accessibilityRole="header">
            Filters
          </Text>
          <Pressable onPress={f.reset} accessibilityRole="button" testID="filters-reset" hitSlop={8}>
            <Text style={{ color: t.primary, fontWeight: '600' }}>Reset</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Section title="Breed group">
            {catalog.groupIds.map(id => {
              const g = catalog.groupsById[id];
              return g ? (
                <Pill key={id} label={g.name} on={f.groupIds.includes(id)} onPress={() => f.toggleGroup(id)} />
              ) : null;
            })}
          </Section>

          <Section title="Size">
            {SIZE_BANDS.map(s => (
              <Pill key={s} label={s} on={f.sizeBands.includes(s)} onPress={() => f.toggleSize(s)} />
            ))}
          </Section>

          <Section title="Coat length">
            {COAT_LENGTHS.map(c => (
              <Pill key={c} label={c} on={f.coatLengths.includes(c)} onPress={() => f.toggleCoat(c)} />
            ))}
          </Section>

          <Section title="Hypoallergenic">
            {(['any', 'yes', 'no'] as HypoallergenicFilter[]).map(v => (
              <Pill key={v} label={v} on={f.hypoallergenic === v} onPress={() => f.setHypoallergenic(v)} />
            ))}
          </Section>

          <Text style={[styles.sectionTitle, { color: t.text }]}>Minimum trait score</Text>
          {THRESHOLD_TRAITS.map(trait => (
            <View key={trait} style={styles.traitRow}>
              <Text style={[styles.traitLabel, { color: t.text }]}>{TRAIT_LABEL[trait]}</Text>
              <View style={styles.pills}>
                {[0, 2, 3, 4, 5].map(n => (
                  <Pill
                    key={n}
                    label={n === 0 ? 'Any' : `${n}+`}
                    on={(f.traitMins[trait] ?? 0) === n}
                    onPress={() => f.setTraitMin(trait, n)}
                    small
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>

        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          testID="filters-done"
          style={[styles.done, { backgroundColor: t.primary }]}>
          <Text style={{ color: t.onPrimary, fontWeight: '700', fontSize: 15 }}>
            Show {resultCount} {resultCount === 1 ? 'breed' : 'breeds'}
          </Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: t.text }]}>{title}</Text>
      <View style={styles.pills}>{children}</View>
    </View>
  );
}

function Pill({
  label,
  on,
  onPress,
  small,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  small?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={[
        styles.pill,
        small && styles.pillSmall,
        { backgroundColor: on ? t.primary : t.surface, borderColor: on ? t.primary : t.border },
      ]}>
      <Text style={{ color: on ? t.onPrimary : t.text, fontSize: 13, textTransform: 'capitalize' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 20, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 24 },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  pillSmall: { paddingHorizontal: 10, paddingVertical: 5 },
  traitRow: { marginBottom: 10 },
  traitLabel: { fontSize: 13, marginBottom: 5 },
  done: { margin: 16, padding: 14, borderRadius: 12, alignItems: 'center' },
});
