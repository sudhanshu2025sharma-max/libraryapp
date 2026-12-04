import React, {useState} from 'react';
import {ScrollView, StatusBar, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {api} from '../api';
import {AppButton} from '../components/AppButton';
import {useDialog} from '../components/AppDialog';
import {Icon} from '../components/Icon';
import {AppText} from '../components/AppText';
import {colors, radius, spacing} from '../theme';

type Library = {library_id?: string; name?: string};

export function ExploreScreen({onArrivals, onEbooks, onDiscovery}: {onArrivals: () => void; onEbooks: () => void; onDiscovery: () => void}) {
  const safe = useSafeAreaInsets();
  const {showDialog} = useDialog();
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [loading, setLoading] = useState(false);

  async function loadLibraries() {
    setLoading(true);
    try {setLibraries(await api<Library[]>('/koha/libraries/'));}
    catch (error) {showDialog({title: 'Library connection', message: error instanceof Error ? error.message : 'Please try again.'});}
    finally {setLoading(false);}
  }

  return <ScrollView style={styles.fill} contentContainerStyle={[styles.content, {paddingTop: safe.top + spacing.xl}]}><StatusBar backgroundColor={colors.cream} barStyle="dark-content" /><AppText variant="tiny" color="moss" style={styles.eyebrow}>DISCOVER MORE</AppText><AppText variant="title">Explore</AppText><AppText color="muted" style={styles.intro}>Browse digital titles and recently added books.</AppText><TouchableOpacity accessibilityRole="button" onPress={onEbooks} style={styles.ebooks}><View style={styles.ebooksSymbol}><Icon name="book" size={145} color="white"/></View><AppText variant="tiny" color="surface" style={styles.eyebrow}>YOUR DIGITAL LIBRARY</AppText><AppText variant="section" color="surface">E-resources</AppText><AppText color="surface" style={styles.ebookDescription}>Explore e-books by title, subject, or keyword.</AppText><AppText variant="bodyMedium" color="surface">Enter the digital library  ↗</AppText></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={onArrivals} style={styles.arrivals}><AppText variant="tiny" color="moss" style={styles.eyebrow}>FRESH ON THE SHELVES</AppText><AppText variant="section">New arrivals</AppText><AppText color="muted" style={styles.arrivalDescription}>Browse books recently added to the library.</AppText><AppText variant="bodyMedium" color="forest">Explore books  ↗</AppText></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Library Discovery" onPress={onDiscovery} style={styles.arrivals}><Icon name="search" color={colors.forest} /><AppText variant="section" style={styles.section}>Library Discovery</AppText><AppText color="muted" style={styles.arrivalDescription}>Search books, articles, journals and more. Open to guests.</AppText><AppText variant="bodyMedium" color="forest">Search the collection  ↗</AppText></TouchableOpacity><AppText variant="section" style={styles.section}>Library locations</AppText><AppButton label={loading ? 'Connecting to Koha…' : 'View library locations'} onPress={loadLibraries} busy={loading} />{libraries.map((library, index) => <View key={library.library_id || index} style={styles.library}><AppText variant="bodyMedium">{library.name || library.library_id || 'Library'}</AppText></View>)}</ScrollView>;
}

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: colors.cream}, content: {paddingHorizontal: spacing.xl, paddingBottom: 120},
  eyebrow: {letterSpacing: 1.7, marginBottom: spacing.sm}, intro: {marginTop: spacing.sm, marginBottom: spacing.xl},
  arrivals: {backgroundColor: colors.pale, borderRadius: radius.xl, padding: spacing.xl, marginBottom: spacing.lg},
  ebooks: {backgroundColor: colors.ink, borderRadius: radius.xl, padding: spacing.xl, marginBottom: spacing.lg, overflow: 'hidden'},
  ebooksSymbol: {position: 'absolute', right: 10, top: -24, opacity: 0.14}, symbolText: {fontSize: 150}, ebookDescription: {marginTop: spacing.sm, marginBottom: spacing.xl, opacity: 0.86},
  arrivalDescription: {marginTop: spacing.sm, marginBottom: spacing.xl},
  section: {marginTop: spacing.xxl, marginBottom: spacing.md},
  library: {backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg, marginTop: spacing.sm},
});
