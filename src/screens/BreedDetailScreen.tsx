import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { CachedImage } from '../components/CachedImage';
import { ExerciseBar, TraitScale } from '../components/TraitScale';
import { rangeLabel } from '../domain/derive';
import { useBreedDetail } from '../hooks/useBreedDetail';
import type { BreedDetailProps } from '../navigation/types';
import { useTheme } from '../theme/theme';
import type { Breed, BreedImage, TraitKey } from '../types/domain';

type Tab = 'Overview' | 'Traits' | 'Gallery';
const TABS: Tab[] = ['Overview', 'Traits', 'Gallery'];

export function BreedDetailScreen({ route }: BreedDetailProps) {
  const t = useTheme();
  const { data, isLoading, error, refetch } = useBreedDetail(route.params.id);
  const [tab, setTab] = useState<Tab>('Overview');

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.primary} />
      </View>
    );
  }
  if (error || !data) {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <Text style={[styles.title, { color: t.text }]}>Couldn't load this breed</Text>
        <Text style={{ color: t.textMuted, marginVertical: 8 }}>{error?.message}</Text>
        <Pressable onPress={() => void refetch()} accessibilityRole="button" style={[styles.btn, { backgroundColor: t.primary }]}>
          <Text style={{ color: t.onPrimary, fontWeight: '700' }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: t.bg }]}>
      <View style={[styles.tabs, { borderColor: t.border, backgroundColor: t.surface }]} accessibilityRole="tablist">
        {TABS.map(name => (
          <Pressable
            key={name}
            onPress={() => setTab(name)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            testID={`tab-${name}`}
            style={[styles.tab, tab === name && { borderBottomColor: t.primary }]}>
            <Text style={{ color: tab === name ? t.primary : t.textMuted, fontWeight: '700' }}>{name}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'Overview' && <Overview breed={data} />}
      {tab === 'Traits' && <Traits breed={data} />}
      {tab === 'Gallery' && <Gallery images={data.images} />}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  const t = useTheme();
  if (!value) return null;
  return (
    <View style={styles.fact}>
      <Text style={[styles.factLabel, { color: t.textMuted }]}>{label}</Text>
      <Text style={[styles.factValue, { color: t.text }]}>{value}</Text>
    </View>
  );
}

function Overview({ breed }: { breed: Breed }) {
  const t = useTheme();
  const hero = breed.images[0];
  const origin = [breed.origin.country, breed.origin.region, breed.origin.era].filter(Boolean).join(' · ');
  return (
    <ScrollView contentContainerStyle={styles.pad} testID="overview">
      {hero && (
        <CachedImage
          uri={hero.medium}
          variant="medium"
          style={styles.hero}
          accessibilityLabel={`Photo of ${breed.name}`}
        />
      )}
      <Text style={[styles.h1, { color: t.text }]}>{breed.name}</Text>
      {breed.description !== '' && (
        <Text style={[styles.body, { color: t.text }]}>{breed.description}</Text>
      )}
      <Fact label="Life span" value={rangeLabel(breed.life, 'years')} />
      <Fact label="Weight (male)" value={rangeLabel(breed.maleWeight, 'kg')} />
      <Fact label="Weight (female)" value={rangeLabel(breed.femaleWeight, 'kg')} />
      <Fact label="Height (male)" value={rangeLabel(breed.maleHeight, 'cm')} />
      <Fact label="Height (female)" value={rangeLabel(breed.femaleHeight, 'cm')} />
      <Fact label="Origin" value={origin || null} />
      <Fact label="Coat" value={[breed.coat.type, breed.coat.length].filter(Boolean).join(', ') || null} />
      <Fact label="Hypoallergenic" value={breed.hypoallergenic ? 'Yes' : 'No'} />
      <Fact label="Other names" value={breed.otherNames.join(', ') || null} />
      <Fact label="Recognized by" value={breed.recognizedBy.join(', ') || null} />
    </ScrollView>
  );
}

const SCALES: Array<{ key: TraitKey; label: string; low: string; high: string }> = [
  { key: 'energy', label: 'Energy', low: 'Calm', high: 'Energetic' },
  { key: 'barking', label: 'Barking', low: 'Quiet', high: 'Vocal' },
  { key: 'drooling', label: 'Drooling', low: 'Dry', high: 'Drooly' },
  { key: 'grooming', label: 'Grooming', low: 'Low upkeep', high: 'High upkeep' },
  { key: 'shedding', label: 'Shedding', low: 'Minimal', high: 'Heavy' },
  { key: 'trainability', label: 'Trainability', low: 'Stubborn', high: 'Eager' },
  { key: 'good_with_dogs', label: 'Good with dogs', low: 'Selective', high: 'Sociable' },
  { key: 'good_with_children', label: 'Good with children', low: 'Cautious', high: 'Great' },
  { key: 'good_with_strangers', label: 'Good with strangers', low: 'Wary', high: 'Welcoming' },
  { key: 'apartment_friendly', label: 'Apartment friendly', low: 'Needs space', high: 'Adaptable' },
];

function Traits({ breed }: { breed: Breed }) {
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.pad} testID="traits">
      {SCALES.map(s => (
        <TraitScale key={s.key} label={s.label} value={breed.traits[s.key]} low={s.low} high={s.high} />
      ))}
      <ExerciseBar minutes={breed.traits.exercise_minutes} />
      {breed.temperament.length > 0 && (
        <>
          <Text style={[styles.h2, { color: t.text }]}>Temperament</Text>
          <View style={styles.tags}>
            {breed.temperament.map(tag => (
              <View key={tag} style={[styles.tag, { backgroundColor: t.surfaceAlt }]}>
                <Text style={{ color: t.text, fontSize: 13 }}>{tag}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function Attribution({ image }: { image: BreedImage }) {
  const t = useTheme();
  const a = image.attribution;
  const parts = [a.author && `Photo: ${a.author}`, a.license, a.source].filter(Boolean).join(' · ');
  if (!parts) return <Text style={[styles.attr, { color: t.textMuted }]}>Attribution unavailable</Text>;
  return (
    <View>
      <Text style={[styles.attr, { color: t.textMuted }]}>{parts}</Text>
      <View style={styles.links}>
        {a.licenseUrl && <LinkText label="License" url={a.licenseUrl} />}
        {a.sourceUrl && <LinkText label="Source" url={a.sourceUrl} />}
      </View>
    </View>
  );
}

function LinkText({ label, url }: { label: string; url: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => void Linking.openURL(url).catch(() => undefined)} accessibilityRole="link" hitSlop={8}>
      <Text style={{ color: t.primary, fontSize: 12, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}

/**
 * Pager of `medium` images (600px, ~40 KB). Tapping opens the `large` (1200px) variant
 * full-screen; that is the only place `large` is ever downloaded/cached.
 */
function Gallery({ images }: { images: BreedImage[] }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<BreedImage | null>(null);

  if (images.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={{ color: t.textMuted }}>No photos for this breed</Text>
      </View>
    );
  }
  const current = images[index] ?? images[0];
  return (
    <View style={styles.flex} testID="gallery">
      <FlatList
        data={images}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={i => i.id}
        initialNumToRender={1}
        windowSize={3}
        maxToRenderPerBatch={1}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={e => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <Pressable
            onPress={() => setZoom(item)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo ${i + 1} of ${images.length}. Double tap to enlarge`}
            style={{ width }}>
            <CachedImage uri={item.medium} variant="medium" style={{ width, height: width * 0.8 }} resizeMode="cover" />
          </Pressable>
        )}
        style={styles.pager}
      />
      <View style={styles.pad}>
        <Text style={[styles.counter, { color: t.text }]}>
          {index + 1} / {images.length}
        </Text>
        {current && <Attribution image={current} />}
      </View>

      <Modal visible={!!zoom} animationType="fade" onRequestClose={() => setZoom(null)} transparent={false}>
        <View style={styles.zoom}>
          {zoom && (
            <>
              {/* medium sits underneath as an instant placeholder while `large` loads */}
              <CachedImage uri={zoom.medium} variant="medium" style={StyleSheet.absoluteFill} resizeMode="contain" />
              <CachedImage uri={zoom.large} variant="large" style={StyleSheet.absoluteFill} resizeMode="contain" />
            </>
          )}
          <Pressable onPress={() => setZoom(null)} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  pad: { padding: 16 },
  title: { fontSize: 18, fontWeight: '700' },
  btn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  hero: { width: '100%', height: 220, borderRadius: 14, marginBottom: 14 },
  h1: { fontSize: 26, fontWeight: '800', marginBottom: 8 },
  h2: { fontSize: 16, fontWeight: '700', marginTop: 6, marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 14 },
  fact: { flexDirection: 'row', paddingVertical: 6 },
  factLabel: { width: 130, fontSize: 13 },
  factValue: { flex: 1, fontSize: 14, fontWeight: '500' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  pager: { flexGrow: 0 },
  counter: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  attr: { fontSize: 12, lineHeight: 17 },
  links: { flexDirection: 'row', gap: 16, marginTop: 4 },
  zoom: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', top: 54, right: 20, backgroundColor: '#0008', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  closeText: { color: '#fff', fontWeight: '700' },
});
