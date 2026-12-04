import React, {useEffect, useRef, useState} from 'react';
import {Animated, FlatList, RefreshControl, ScrollView, StatusBar, StyleSheet, TextInput, TouchableOpacity, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AppButton} from '../components/AppButton';
import {AppText} from '../components/AppText';
import {EbookCard} from '../components/EbookCard';
import {EmptyState} from '../components/EmptyState';
import {LoadingSkeleton} from '../components/LoadingSkeleton';
import {Ebook, EbookMode, EbookOverview, getEbookOverview, getEbooks} from '../data/ebooks';
import {colors, radius, spacing, typography} from '../theme';

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('');
const modes: {value: EbookMode; label: string; icon: string}[] = [
  {value: 'az', label: 'A–Z Titles', icon: 'A'},
  {value: 'subject', label: 'Subjects', icon: '◈'},
  {value: 'keyword', label: 'Keywords', icon: '⌕'},
];

type Props = {onBack: () => void; onBook: (book: Ebook) => void};

export function EResourcesScreen({onBack, onBook}: Props) {
  const safe = useSafeAreaInsets();
  const float = useRef(new Animated.Value(0)).current;
  const forceNext = useRef(false);
  const generation = useRef(0);
  const [overview, setOverview] = useState<EbookOverview | null>(null);
  const [mode, setMode] = useState<EbookMode>('az');
  const [letter, setLetter] = useState('A');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [books, setBooks] = useState<Ebook[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {let live = true; getEbookOverview().then(value => {if (live) setOverview(value);}).catch(() => {}); return () => {live = false;};}, []);
  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(float, {toValue: 1, duration: 2800, useNativeDriver: true}),
      Animated.timing(float, {toValue: 0, duration: 2800, useNativeDriver: true}),
    ]));
    animation.start();
    return () => animation.stop();
  }, [float]);
  useEffect(() => {const timer = setTimeout(() => setQuery(draft.trim()), 350); return () => clearTimeout(timer);}, [draft]);
  useEffect(() => {
    const run = ++generation.current;
    const force = forceNext.current;
    forceNext.current = false;
    setBooks([]); setCursor(null); setHasMore(false); setError('');
    if (mode !== 'az' && query.length < 2) {setLoading(false); setRefreshing(false); return () => {generation.current += 1;};}
    setLoading(true);
    getEbooks(mode, query, letter, '', force).then(page => {
      if (generation.current !== run) return;
      setBooks(page.results); setCursor(page.next_cursor); setHasMore(page.has_more);
    }).catch(cause => {if (generation.current === run) setError(cause instanceof Error ? cause.message : 'Please try again.');}).finally(() => {if (generation.current === run) {setLoading(false); setRefreshing(false);}});
    return () => {generation.current += 1;};
  }, [mode, letter, query, refreshCount]);

  async function loadMore() {
    if (!hasMore || !cursor || loading || loadingMore) return;
    const run = generation.current;
    setLoadingMore(true);
    try {
      const page = await getEbooks(mode, query, letter, cursor);
      if (generation.current === run) {setBooks(current => [...current, ...page.results]); setCursor(page.next_cursor); setHasMore(page.has_more);}
    } catch (cause) {if (generation.current === run) setError(cause instanceof Error ? cause.message : 'Could not load more books.');}
    finally {if (generation.current === run) setLoadingMore(false);}
  }

  function selectMode(next: EbookMode) {setMode(next); setDraft(''); setQuery('');}
  const ready = mode === 'az' || query.length >= 2;
  return <View style={styles.fill}><StatusBar backgroundColor={colors.cream} barStyle="dark-content" /><FlatList
    data={books} keyExtractor={item => String(item.id)} renderItem={({item, index}) => <EbookCard book={item} index={index} onPress={() => onBook(item)} />}
    contentContainerStyle={[styles.content, {paddingTop: safe.top + spacing.md}]}
    keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {forceNext.current = true; setRefreshing(true); setRefreshCount(value => value + 1);}} tintColor={colors.forest} />}
    ListHeaderComponent={<>
      <View style={styles.top}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}><AppText variant="section">‹</AppText></TouchableOpacity><AppText variant="tiny" color="moss" style={styles.topLabel}>YOUR DIGITAL LIBRARY</AppText><View style={styles.topMark}><AppText variant="section" color="forest">✳</AppText></View></View>
      <View style={styles.hero}><View style={styles.heroRing} /><Animated.View style={[styles.heroOrb, {transform: [{translateY: float.interpolate({inputRange: [0, 1], outputRange: [0, -16]})}]}]}><AppText color="surface" style={styles.orbGlyph}>◈</AppText></Animated.View><View style={styles.heroContent}><View style={styles.heroPill}><AppText variant="tiny" color="surface" style={styles.heroEyebrow}>E-RESOURCES / E-BOOKS</AppText></View><AppText variant="title" color="surface" style={styles.heroTitle}>A library without walls.</AppText><AppText color="surface" style={styles.heroCopy}>Ideas to explore, wherever your curiosity takes you.</AppText><View style={styles.heroBottom}><AppText variant="section" color="surface">{overview ? overview.total.toLocaleString('en-IN') : '✦'}</AppText><AppText variant="caption" color="surface" style={styles.heroCount}>digital books to discover</AppText></View></View></View>
      <View style={styles.modeRow}>{modes.map(item => <TouchableOpacity key={item.value} accessibilityRole="tab" accessibilityState={{selected: mode === item.value}} onPress={() => selectMode(item.value)} style={[styles.mode, mode === item.value && styles.modeActive]}><AppText variant="cardTitle" color={mode === item.value ? 'surface' : 'forest'}>{item.icon}</AppText><AppText variant="caption" color={mode === item.value ? 'surface' : 'forest'} style={styles.modeLabel}>{item.label}</AppText></TouchableOpacity>)}</View>
      {mode !== 'az' && <View style={styles.search}><AppText variant="section" color="moss">⌕</AppText><TextInput value={draft} onChangeText={setDraft} placeholder={mode === 'subject' ? 'Find a subject, e.g. engineering' : 'Title, author, publisher, or ISBN'} placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false} style={styles.input} accessibilityLabel={mode === 'subject' ? 'Search subjects' : 'Search e-books'} />{draft.length > 0 && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setDraft('')}><AppText variant="button" color="muted">×</AppText></TouchableOpacity>}</View>}
      {mode === 'az' && <><View style={styles.sectionHeading}><AppText variant="tiny" color="moss" style={styles.eyebrow}>FIND YOUR NEXT READ</AppText><AppText variant="section">Browse by title</AppText></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letters}>{letters.map(item => <TouchableOpacity key={item} accessibilityRole="button" accessibilityState={{selected: item === letter}} onPress={() => setLetter(item)} style={[styles.letter, item === letter && styles.letterActive]}><AppText variant="bodyMedium" color={item === letter ? 'surface' : 'forest'}>{item}</AppText></TouchableOpacity>)}</ScrollView></>}
      {mode === 'subject' && <><View style={styles.sectionHeading}><AppText variant="tiny" color="moss" style={styles.eyebrow}>EXPLORE BY DISCIPLINE</AppText><AppText variant="section">Popular subjects</AppText></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subjects}>{overview?.subjects.slice(0, 12).map(item => <TouchableOpacity key={item.name} accessibilityRole="button" onPress={() => {setDraft(item.name); setQuery(item.name);}} style={[styles.subjectChip, query === item.name && styles.subjectActive]}><AppText variant="bodyMedium" color={query === item.name ? 'surface' : 'forest'}>{item.name}</AppText><AppText variant="caption" color={query === item.name ? 'surface' : 'muted'}>{item.book_count.toLocaleString('en-IN')}</AppText></TouchableOpacity>)}</ScrollView></>}
      {mode === 'keyword' && <View style={styles.tip}><AppText variant="bodyMedium" color="forest">Try an ISBN with or without hyphens</AppText><AppText color="muted">Search also finds words in titles, authors, publishers, and subjects.</AppText></View>}
      <View style={styles.resultHeading}><View><AppText variant="tiny" color="moss" style={styles.eyebrow}>{mode === 'az' ? `LETTER ${letter}` : mode === 'subject' ? 'SUBJECT SHELF' : 'SEARCH RESULTS'}</AppText><AppText variant="section">{mode === 'az' ? 'Open a new chapter' : query ? 'Books for you' : 'Your next discovery'}</AppText></View>{books.length > 0 && <AppText variant="caption" color="muted">{books.length} shown</AppText>}</View>
    </>}
    ListEmptyComponent={loading ? <LoadingSkeleton rows={4} /> : <EmptyState icon={error ? '!' : ready ? '⌕' : '◈'} title={error ? 'Could not load books' : ready ? 'No books found' : mode === 'subject' ? 'Choose a subject' : 'Search the collection'} message={error || (ready ? 'Try another search or browse a different letter.' : mode === 'subject' ? 'Tap a subject above or enter your own.' : 'Enter a title, author, publisher, or ISBN.')} actionLabel={error ? 'Try again' : undefined} onAction={error ? () => {forceNext.current = true; setRefreshCount(value => value + 1);} : undefined} />}
    ListFooterComponent={!loading && books.length > 0 && hasMore ? <AppButton label={loadingMore ? 'Loading…' : 'Discover more'} onPress={loadMore} busy={loadingMore} style={styles.more} /> : null}
  /></View>;
}

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: colors.cream}, content: {paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl},
  top: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg},
  back: {height: 42, width: 42, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center'}, topLabel: {letterSpacing: 1.8}, topMark: {width: 42, alignItems: 'center'},
  hero: {height: 265, borderRadius: radius.xl, backgroundColor: colors.ink, overflow: 'hidden'}, heroRing: {position: 'absolute', width: 240, height: 240, borderRadius: 120, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', top: -100, right: -80}, heroOrb: {position: 'absolute', right: -12, bottom: 4}, orbGlyph: {fontSize: 170, opacity: 0.16},
  heroContent: {flex: 1, justifyContent: 'space-between', padding: spacing.xl}, heroPill: {alignSelf: 'flex-start', backgroundColor: colors.glass, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm}, heroEyebrow: {letterSpacing: 1.5}, heroTitle: {maxWidth: '80%', fontSize: 31, lineHeight: 36}, heroCopy: {maxWidth: '82%', opacity: 0.88}, heroBottom: {flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm}, heroCount: {opacity: 0.82},
  modeRow: {flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl}, mode: {flex: 1, minHeight: 77, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 2}, modeActive: {backgroundColor: colors.forest, borderColor: colors.forest}, modeLabel: {fontWeight: '700'},
  search: {height: 56, marginTop: spacing.xl, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg}, input: {flex: 1, color: colors.ink, fontSize: typography.body.fontSize},
  sectionHeading: {marginTop: spacing.xxl, marginBottom: spacing.md}, eyebrow: {letterSpacing: 1.6, marginBottom: spacing.xs},
  letters: {gap: spacing.sm, paddingBottom: spacing.xs}, letter: {width: 39, height: 39, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md}, letterActive: {backgroundColor: colors.forest, borderColor: colors.forest},
  subjects: {gap: spacing.sm, paddingBottom: spacing.xs}, subjectChip: {borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, minWidth: 145, padding: spacing.md, gap: spacing.xs}, subjectActive: {backgroundColor: colors.forest, borderColor: colors.forest},
  tip: {backgroundColor: colors.pale, borderRadius: radius.md, padding: spacing.lg, marginTop: spacing.xl, gap: spacing.xs},
  resultHeading: {flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: spacing.xxl, marginBottom: spacing.md}, more: {marginTop: spacing.md},
});
