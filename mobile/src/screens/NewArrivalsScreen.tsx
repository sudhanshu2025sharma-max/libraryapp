import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AppButton} from '../components/AppButton';
import {AppText} from '../components/AppText';
import {BookCard} from '../components/BookCard';
import {BookCover} from '../components/BookCover';
import {EmptyState} from '../components/EmptyState';
import {LoadingSkeleton} from '../components/LoadingSkeleton';
import {Arrival, getArrivals} from '../data/newArrivals';
import {colors, radius, spacing, typography} from '../theme';

type Props = {onBack: () => void; onBook: (book: Arrival) => void};

const topics = ['All', 'Science', 'History', 'Fiction', 'Physics'];
const SHELF_TITLES = ['New & Trending', 'Staff Picks']; // only 2 rows
const {width: SW} = Dimensions.get('window');

// Cover slot — image must FILL this box
const COVER_W = 148;
const COVER_H = 220;
const COVER_GAP = 12;
const ITEM_W = COVER_W + COVER_GAP;

/* ─── Cover that fills the slot (scale-to-fit) ─── */
function ShelfCover({book, onPress}: {book: Arrival; onPress: () => void}) {
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <Pressable
      onPressIn={() => Animated.spring(scale, {toValue: 0.95, useNativeDriver: true, speed: 40}).start()}
      onPressOut={() => Animated.spring(scale, {toValue: 1, useNativeDriver: true, speed: 20}).start()}
      onPress={onPress}
      style={{width: ITEM_W, alignItems: 'center'}}>
      <Animated.View style={[styles.coverSlot, {transform: [{scale}]}]}>
        {/* 
          BookCover often renders smaller than its parent.
          We force it to fill by absolute-fill + scale.
        */}
        <View style={styles.coverFill}>
          <BookCover
            id={book.id}
            title={book.title}
            category={book.category}
            uri={book.cover_url}
            featured
          />
        </View>
      </Animated.View>
    </Pressable>
  );
}

/* ─── Auto-scroll shelf (alternating direction) ─── */
function AutoShelf({
  title,
  books,
  index,
  onBook,
}: {
  title: string;
  books: Arrival[];
  index: number;
  onBook: (b: Arrival) => void;
}) {
  const goLeft = index % 2 === 0;
  const tx = useRef(new Animated.Value(0)).current;

  const loopData = useMemo(() => {
    if (!books.length) return [];
    // enough copies so track is always wider than screen
    const base = books.length >= 3 ? books : [...books, ...books, ...books];
    return [...base, ...base];
  }, [books]);

  const distance = (loopData.length / 2) * ITEM_W;

  useEffect(() => {
    if (distance <= 0) return;
    tx.setValue(goLeft ? 0 : -distance);
    const anim = Animated.loop(
      Animated.timing(tx, {
        toValue: goLeft ? -distance : 0,
        duration: Math.max(14000, distance * 20),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [distance, goLeft, tx]);

  if (!books.length) return null;

  return (
    <View style={styles.shelf}>
      <AppText variant="bodyMedium" color="forest" style={styles.shelfTitle}>
        {title}
      </AppText>
      <View style={styles.shelfClip}>
        <Animated.View style={[styles.shelfTrack, {transform: [{translateX: tx}]}]}>
          {loopData.map((book, i) => (
            <ShelfCover key={`${book.id}-${i}`} book={book} onPress={() => onBook(book)} />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

function AnimatedBookCard({book, index, onPress}: {book: Arrival; index: number; onPress: () => void}) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 480,
      delay: Math.min(index, 6) * 60,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, progress]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{translateY: progress.interpolate({inputRange: [0, 1], outputRange: [22, 0]})}],
      }}>
      <BookCard book={book} onPress={onPress} />
    </Animated.View>
  );
}

function FeaturedBook({book, onPress}: {book: Arrival; onPress: () => void}) {
  const shimmer = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  useEffect(() => {
    Animated.spring(scale, {toValue: 1, useNativeDriver: true, speed: 10, bounciness: 7}).start();
    Animated.loop(
      Animated.timing(shimmer, {toValue: 1, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true}),
    ).start();
  }, [shimmer, scale]);
  return (
    <Animated.View style={{transform: [{scale}]}}>
      <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={styles.featured}>
        <View style={styles.featuredCoverWrap}>
          <BookCover id={book.id} title={book.title} category={book.category} uri={book.cover_url} featured />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.shimmer,
              {
                transform: [
                  {translateX: shimmer.interpolate({inputRange: [0, 1], outputRange: [-120, 220]})},
                  {rotate: '18deg'},
                ],
              },
            ]}
          />
        </View>
        <View style={styles.featuredBody}>
          <View style={styles.featuredBadge}>
            <View style={styles.badgeDot} />
            <AppText variant="tiny" color="forest">LATEST ARRIVAL</AppText>
          </View>
          <AppText variant="cardTitle" numberOfLines={3} style={styles.featuredTitle}>{book.title}</AppText>
          <AppText variant="caption" color="muted" numberOfLines={2}>{book.author || 'From the library collection'}</AppText>
          <AppText variant="bodyMedium" color="forest" style={styles.featuredLink}>Take a closer look  ↗</AppText>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

function Chip({label, active, onPress}: {label: string; active: boolean; onPress: () => void}) {
  const anim = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(anim, {toValue: active ? 1 : 0, useNativeDriver: false, speed: 18, bounciness: 10}).start();
  }, [active, anim]);
  const bg = anim.interpolate({inputRange: [0, 1], outputRange: [colors.surface, colors.forest]});
  const border = anim.interpolate({inputRange: [0, 1], outputRange: [colors.line, colors.forest]});
  return (
    <Pressable onPress={onPress}>
      <Animated.View style={[styles.chip, {backgroundColor: bg, borderColor: border}]}>
        <AppText variant="bodyMedium" color={active ? 'surface' : 'forest'}>{label}</AppText>
      </Animated.View>
    </Pressable>
  );
}

export function NewArrivalsScreen({onBack, onBook}: Props) {
  const safe = useSafeAreaInsets();
  const generation = useRef(0);
  const forceNext = useRef(false);

  const float = useRef(new Animated.Value(0)).current;
  const appear = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(new Animated.Value(0)).current;
  const searchFocus = useRef(new Animated.Value(0)).current;

  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [books, setBooks] = useState<Arrival[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    Animated.timing(appear, {toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true}).start();
    const drift = Animated.loop(Animated.sequence([
      Animated.timing(float, {toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
      Animated.timing(float, {toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
    ]));
    const rotate = Animated.loop(Animated.timing(spin, {toValue: 1, duration: 18000, easing: Easing.linear, useNativeDriver: true}));
    const beat = Animated.loop(Animated.sequence([
      Animated.timing(pulse, {toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true}),
      Animated.timing(pulse, {toValue: 0, duration: 1400, easing: Easing.in(Easing.quad), useNativeDriver: true}),
    ]));
    drift.start(); rotate.start(); beat.start();
    return () => {drift.stop(); rotate.stop(); beat.stop();};
  }, [appear, float, spin, pulse]);

  useEffect(() => {
    Animated.timing(searchFocus, {toValue: focused ? 1 : 0, duration: 220, useNativeDriver: false}).start();
  }, [focused, searchFocus]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(draft.trim()), 350);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    const run = ++generation.current;
    const force = forceNext.current;
    forceNext.current = false;
    setLoading(true); setBooks([]); setError(''); setPage(1);
    getArrivals(1, query, force)
      .then(r => {
        if (generation.current !== run) return;
        setBooks(r.results); setPage(r.page); setTotal(r.total); setHasNext(r.has_next);
      })
      .catch(e => {if (generation.current === run) setError(e instanceof Error ? e.message : 'Please try again.');})
      .finally(() => {if (generation.current === run) {setLoading(false); setRefreshing(false);}});
    return () => {generation.current += 1;};
  }, [query, refreshCount]);

  async function loadMore() {
    if (loading || loadingMore || !hasNext) return;
    const run = generation.current;
    setLoadingMore(true);
    try {
      const r = await getArrivals(page + 1, query);
      if (generation.current === run) {
        setBooks(c => [...c, ...r.results]); setPage(r.page); setHasNext(r.has_next);
      }
    } catch (e) {
      if (generation.current === run) setError(e instanceof Error ? e.message : 'Could not load more.');
    } finally {
      if (generation.current === run) setLoadingMore(false);
    }
  }

  // 2 shelves × 6 books, then featured, then list
  let shelfPool: Arrival[] = [];
  let featured: Arrival | null = null;
  let listBooks: Arrival[] = [];

  if (books.length) {
    if (query) {
      featured = books[0];
      listBooks = books.slice(1);
    } else {
      const take = Math.min(12, Math.max(0, books.length - 1));
      shelfPool = books.slice(0, take);
      featured = books[take] ?? null;
      listBooks = books.slice(take + 1);
    }
  }

  const heroTranslate = scrollY.interpolate({inputRange: [-100, 0, 300], outputRange: [-30, 0, -80], extrapolate: 'clamp'});
  const heroScale = scrollY.interpolate({inputRange: [-150, 0], outputRange: [1.15, 1], extrapolate: 'clamp'});
  const heroOpacity = scrollY.interpolate({inputRange: [0, 200, 320], outputRange: [1, 0.6, 0.2], extrapolate: 'clamp'});
  const spinDeg = spin.interpolate({inputRange: [0, 1], outputRange: ['0deg', '360deg']});
  const pulseScale = pulse.interpolate({inputRange: [0, 1], outputRange: [1, 1.08]});
  const pulseOpacity = pulse.interpolate({inputRange: [0, 1], outputRange: [0.45, 0]});
  const miniOpacity = scrollY.interpolate({inputRange: [160, 240], outputRange: [0, 1], extrapolate: 'clamp'});
  const miniTranslate = scrollY.interpolate({inputRange: [160, 240], outputRange: [-20, 0], extrapolate: 'clamp'});
  const searchBorder = searchFocus.interpolate({inputRange: [0, 1], outputRange: [colors.line, colors.forest]});
  const searchShadow = searchFocus.interpolate({inputRange: [0, 1], outputRange: [0.08, 0.2]});

  return (
    <View style={styles.fill}>
      <StatusBar backgroundColor={colors.cream} barStyle="dark-content" />

      <Animated.View
        pointerEvents="none"
        style={[styles.miniHeader, {paddingTop: safe.top + 8, opacity: miniOpacity, transform: [{translateY: miniTranslate}]}]}>
        <AppText variant="bodyMedium" color="forest">New Arrivals</AppText>
        <Animated.View style={{transform: [{rotate: spinDeg}]}}>
          <AppText variant="bodyMedium" color="moss">✳</AppText>
        </Animated.View>
      </Animated.View>

      <Animated.FlatList
        data={listBooks}
        keyExtractor={b => String(b.id)}
        renderItem={({item, index}) => (
          <View style={styles.listPad}>
            <AnimatedBookCard book={item} index={index} onPress={() => onBook(item)} />
          </View>
        )}
        contentContainerStyle={[styles.content, {paddingTop: safe.top + spacing.md}]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event([{nativeEvent: {contentOffset: {y: scrollY}}}], {useNativeDriver: true})}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {forceNext.current = true; setRefreshing(true); setRefreshCount(v => v + 1);}}
            tintColor={colors.forest}
          />
        }
        ListHeaderComponent={
          <>
            <View style={styles.topRow}>
              <TouchableOpacity onPress={onBack} style={styles.back} accessibilityLabel="Back">
                <AppText variant="section" color="forest">‹</AppText>
              </TouchableOpacity>
              <AppText variant="tiny" color="moss" style={styles.topLabel}>THE LIBRARY EDIT</AppText>
              <Animated.View style={[styles.topSpark, {transform: [{rotate: spinDeg}]}]}>
                <AppText variant="section" color="forest">✳</AppText>
              </Animated.View>
            </View>

            {/* Hero */}
            <Animated.View
              style={[
                styles.hero,
                {
                  opacity: Animated.multiply(appear, heroOpacity),
                  transform: [
                    {translateY: Animated.add(heroTranslate, appear.interpolate({inputRange: [0, 1], outputRange: [24, 0]}))},
                    {scale: heroScale},
                  ],
                },
              ]}>
              <Animated.View style={[styles.heroCircle, {transform: [{rotate: spinDeg}]}]} />
              <Animated.View style={[styles.heroCircleSmall, {transform: [{rotate: spinDeg}]}]} />
              <Animated.View style={[styles.heroPulse, {transform: [{scale: pulseScale}], opacity: pulseOpacity}]} />
              <Animated.View
                style={[
                  styles.heroFlower,
                  {
                    transform: [
                      {translateY: float.interpolate({inputRange: [0, 1], outputRange: [0, -16]})},
                      {rotate: float.interpolate({inputRange: [0, 1], outputRange: ['-16deg', '-4deg']})},
                    ],
                  },
                ]}>
                <AppText color="surface" style={styles.flowerText}>✳</AppText>
              </Animated.View>
              <View style={styles.heroContent}>
                <View style={styles.heroPill}>
                  <Animated.View style={[styles.liveDot, {transform: [{scale: pulseScale}]}]} />
                  <AppText variant="tiny" color="surface" style={styles.heroEyebrow}>FRESH ON THE SHELVES</AppText>
                </View>
                <AppText variant="title" color="surface" style={styles.heroTitle}>The next great read starts here.</AppText>
                <AppText color="surface" style={styles.heroSub}>New voices, fresh ideas, and a reason to turn the page.</AppText>
                <View style={styles.heroFooter}>
                  <View style={styles.heroLine} />
                  <AppText variant="tiny" color="surface">CURATED FOR CURIOUS MINDS  ↗</AppText>
                </View>
              </View>
            </Animated.View>

            {/* Search */}
            <Animated.View style={[styles.search, {borderColor: searchBorder, shadowOpacity: searchShadow as any}]}>
              <AppText variant="section" color="moss">⌕</AppText>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="Search a title, author or idea"
                placeholderTextColor={colors.faint}
                autoCorrect={false}
                style={styles.input}
              />
              {draft.length > 0 && (
                <TouchableOpacity onPress={() => setDraft('')} style={styles.clearBtn}>
                  <AppText variant="button" color="muted">×</AppText>
                </TouchableOpacity>
              )}
            </Animated.View>

            {/* Chips */}
            <AppText variant="tiny" color="moss" style={styles.topicLabel}>EXPLORE A TOPIC</AppText>
            <FlatList
              horizontal
              data={topics}
              keyExtractor={t => t}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              renderItem={({item}) => {
                const active = item === 'All' ? !draft : draft.toLowerCase() === item.toLowerCase();
                return <Chip label={item} active={active} onPress={() => setDraft(item === 'All' ? '' : item)} />;
              }}
            />

            {/* ——— ONLY 2 alternating auto-scroll rows ——— */}
            {shelfPool.length > 0 && (
              <View style={styles.shelvesWrap}>
                {SHELF_TITLES.map((title, i) => (
                  <AutoShelf
                    key={title}
                    title={title}
                    index={i}
                    books={shelfPool.slice(i * 6, i * 6 + 6)}
                    onBook={onBook}
                  />
                ))}
              </View>
            )}

            {/* Just landed */}
            {featured && (
              <>
                <View style={styles.sectionRow}>
                  <View>
                    <AppText variant="tiny" color="moss" style={styles.sectionEyebrow}>START HERE</AppText>
                    <AppText variant="section">Just landed</AppText>
                  </View>
                  <Animated.View style={{transform: [{rotate: spinDeg}]}}>
                    <AppText variant="section" color="moss">✦</AppText>
                  </Animated.View>
                </View>
                <FeaturedBook book={featured} onPress={() => onBook(featured)} />
              </>
            )}

            <View style={styles.sectionRow}>
              <View>
                <AppText variant="tiny" color="moss" style={styles.sectionEyebrow}>
                  {query ? 'YOUR RESULTS' : 'KEEP EXPLORING'}
                </AppText>
                <AppText variant="section">{query ? 'Found for you' : 'On the new shelf'}</AppText>
              </View>
              {!loading && !error && (
                <View style={styles.countPill}>
                  <AppText variant="caption" color="forest">{total} books</AppText>
                </View>
              )}
            </View>
          </>
        }
        ListEmptyComponent={
          loading ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <EmptyState
              icon={error ? '!' : '⌕'}
              title={error ? 'Could not load books' : 'No books found'}
              message={error || 'Try another title, author, or subject.'}
              actionLabel={error ? 'Try again' : undefined}
              onAction={error ? () => {forceNext.current = true; setRefreshCount(v => v + 1);} : undefined}
            />
          )
        }
        ListFooterComponent={
          !loading && listBooks.length > 0 && hasNext ? (
            <AppButton
              label={loadingMore ? 'Loading…' : 'Discover more books'}
              onPress={loadMore}
              busy={loadingMore}
              style={styles.more}
            />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: colors.cream},
  content: {paddingBottom: spacing.xxxl},
  listPad: {paddingHorizontal: spacing.xl},

  miniHeader: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl, paddingBottom: spacing.md,
    backgroundColor: colors.cream, borderBottomWidth: 1, borderBottomColor: colors.line,
  },

  topRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: spacing.lg, paddingHorizontal: spacing.xl,
  },
  back: {
    height: 42, width: 42, backgroundColor: colors.surface, borderColor: colors.line,
    borderWidth: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
  },
  topLabel: {letterSpacing: 2.2},
  topSpark: {height: 42, width: 42, alignItems: 'center', justifyContent: 'center'},

  hero: {
    height: 295, backgroundColor: colors.ink, borderRadius: radius.xl,
    overflow: 'hidden', marginBottom: -25, marginHorizontal: spacing.xl,
  },
  heroCircle: {
    position: 'absolute', width: 300, height: 300, borderRadius: 150, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.19)', right: -120, top: -110, borderStyle: 'dashed',
  },
  heroCircleSmall: {
    position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 1,
    borderColor: 'rgba(231,199,139,0.22)', right: -40, top: 140,
  },
  heroPulse: {
    position: 'absolute', width: 80, height: 80, borderRadius: 40,
    backgroundColor: colors.gold, right: 30, top: 60, opacity: 0.3,
  },
  heroFlower: {position: 'absolute', right: 11, top: -42},
  flowerText: {fontSize: 190, opacity: 0.12},
  heroContent: {flex: 1, padding: spacing.xl, paddingBottom: 48, justifyContent: 'space-between'},
  heroPill: {
    alignSelf: 'flex-start', backgroundColor: colors.glass, borderRadius: radius.lg,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
  },
  liveDot: {width: 7, height: 7, borderRadius: 4, backgroundColor: colors.gold},
  heroEyebrow: {letterSpacing: 1.4},
  heroTitle: {fontSize: 31, lineHeight: 35, maxWidth: '78%'},
  heroSub: {opacity: 0.9, maxWidth: '86%'},
  heroFooter: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
  heroLine: {height: 1, width: 21, backgroundColor: colors.gold},

  search: {
    height: 58, marginHorizontal: spacing.xl + spacing.md, backgroundColor: colors.surface,
    borderRadius: radius.lg, paddingHorizontal: spacing.lg, flexDirection: 'row',
    alignItems: 'center', gap: spacing.sm, borderWidth: 1.5, elevation: 4,
    shadowColor: colors.ink, shadowRadius: 12, shadowOffset: {width: 0, height: 4},
    marginBottom: spacing.xl,
  },
  input: {flex: 1, fontSize: typography.body.fontSize, color: colors.ink},
  clearBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: colors.pale,
    alignItems: 'center', justifyContent: 'center',
  },

  topicLabel: {letterSpacing: 1.8, marginBottom: spacing.md, paddingHorizontal: spacing.xl},
  chips: {gap: spacing.sm, paddingBottom: spacing.xs, paddingHorizontal: spacing.xl},
  chip: {paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderWidth: 1, borderRadius: radius.lg},

  /* 2 auto-scroll shelves — covers FILL the slot */
  shelvesWrap: {marginTop: spacing.xxl},
  shelf: {marginBottom: spacing.xl},
  shelfTitle: {paddingHorizontal: spacing.xl, marginBottom: spacing.md},
  shelfClip: {overflow: 'hidden', width: SW},
  shelfTrack: {flexDirection: 'row', alignItems: 'center'},

  coverSlot: {
    width: COVER_W,
    height: COVER_H,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.pale,
    elevation: 4,
    shadowColor: colors.ink,
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 3},
  },
  // Stretch whatever BookCover renders so it fills the slot
  coverFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // If BookCover is still small, bump this scale (1.15–1.35)
    transform: [{scale: 1.25}],
    alignItems: 'center',
    justifyContent: 'center',
  },

  sectionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: spacing.xxl, marginBottom: spacing.md, paddingHorizontal: spacing.xl,
  },
  sectionEyebrow: {letterSpacing: 1.6, marginBottom: spacing.xs},
  countPill: {
    backgroundColor: colors.pale, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line,
  },

  featured: {
    marginHorizontal: spacing.xl, backgroundColor: colors.surface, borderRadius: radius.xl,
    padding: spacing.md, flexDirection: 'row', gap: spacing.md, borderWidth: 1,
    borderColor: colors.line, elevation: 3, shadowColor: colors.ink, shadowOpacity: 0.1,
    shadowRadius: 12, shadowOffset: {width: 0, height: 4},
  },
  featuredCoverWrap: {overflow: 'hidden', borderRadius: radius.md, position: 'relative'},
  shimmer: {position: 'absolute', top: -40, left: 0, width: 60, height: 260, backgroundColor: 'rgba(255,255,255,0.35)'},
  featuredBody: {flex: 1, justifyContent: 'space-between', paddingVertical: spacing.xs},
  featuredBadge: {
    alignSelf: 'flex-start', backgroundColor: colors.pale, borderRadius: radius.md,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, flexDirection: 'row',
    alignItems: 'center', gap: spacing.xs,
  },
  badgeDot: {width: 6, height: 6, borderRadius: 3, backgroundColor: colors.forest},
  featuredTitle: {marginTop: spacing.sm},
  featuredLink: {marginTop: spacing.sm},

  more: {marginTop: spacing.lg, marginHorizontal: spacing.xl},
});