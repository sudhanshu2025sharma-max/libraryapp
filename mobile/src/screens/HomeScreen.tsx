import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityRole,
  Animated,
  Pressable,
  RefreshControl,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LibraryUser } from '../api';
import { AppText } from '../components/AppText';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { BookCard } from '../components/BookCard';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { Tab } from '../components/BottomTabs';
import { Arrival, getArrivals } from '../data/newArrivals';
import { colors, motion, radius, shadows, spacing } from '../theme';
import {
  FeedPage,
  getFeed,
  PersonalizedResource,
  updateFeedback,
} from '../features/sdi/data';
import { ResourceCard } from '../features/sdi/ResourceCard';

export type HomeStats = {
  issuedCount?: number;
  maxLoans?: number;
  fineAmount?: number;
  dueSoonCount?: number;
  nextDueDate?: string | null;
  activeRequests?: number;
  memberId?: string | null;
};

type Props = {
  user: LibraryUser | null;
  token?: string | null;
  stats?: HomeStats;
  onForYou?: () => void;
  onInterests?: () => void;
  onNotifications?: () => void;
  onResource?: (resource: PersonalizedResource) => void;
  onTab: (tab: Tab) => void;
  onArrivals: () => void;
  onEbooks: () => void;
  onDiscovery: () => void;
  onBook: (book: Arrival) => void;
};

type StatKey = 'issued' | 'fine' | 'due' | 'holds';
type FeedTab = 'forYou' | 'arrivals';

const STAT_KEYS: StatKey[] = ['issued', 'fine', 'due', 'holds'];

function Tactile({
  onPress,
  style,
  accessibilityRole,
  accessibilityLabel,
  children,
}: {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  children: React.ReactNode;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  function onPressIn() {
    Animated.spring(scale, {
      toValue: motion.pressScale,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  }

  function onPressOut() {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 26,
      bounciness: 5,
    }).start();
  }

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatRupees(amount: number) {
  if (amount <= 0) return '₹0';
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

export function HomeScreen({
  user,
  token,
  stats,
  onForYou,
  onInterests,
  onNotifications,
  onResource,
  onTab,
  onArrivals,
  onEbooks,
  onDiscovery,
  onBook,
}: Props) {
  const safe = useSafeAreaInsets();
  const hasPersonalFeed = Boolean(user && token && onResource);

  const [books, setBooks] = useState<Arrival[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [feed, setFeed] = useState<FeedPage | null>(null);
  const [feedError, setFeedError] = useState('');
  const [undo, setUndo] = useState<PersonalizedResource | null>(null);

  const [activeStat, setActiveStat] = useState<StatKey>('issued');
  const [activeFeedTab, setActiveFeedTab] = useState<FeedTab>(
    hasPersonalFeed ? 'forYou' : 'arrivals',
  );
  const [trayWidth, setTrayWidth] = useState(0);
  const [tabBarWidth, setTabBarWidth] = useState(0);

  // Scroll-linked header border
  const scrollY = useRef(new Animated.Value(0)).current;
  const headerBorderOpacity = scrollY.interpolate({
    inputRange: [0, 18],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  // Hero stat segmented selector + contextual detail transition
  const statSlide = useRef(new Animated.Value(0)).current;
  const detailFade = useRef(new Animated.Value(1)).current;

  // Feed tab indicator + content transition
  const feedTabSlide = useRef(
    new Animated.Value(hasPersonalFeed ? 0 : 1),
  ).current;
  const feedFade = useRef(new Animated.Value(1)).current;

  // Borrowing capacity bar animation
  const issuedCount = stats?.issuedCount ?? 0;
  const maxLoans = stats?.maxLoans ?? 0;
  const fineAmount = stats?.fineAmount ?? 0;
  const dueSoonCount = stats?.dueSoonCount ?? 0;
  const nextDueDate = stats?.nextDueDate ?? null;
  const activeRequests = stats?.activeRequests ?? 0;
  const memberId = stats?.memberId ?? null;

  const hasFine = fineAmount > 0;
  const hasDueSoon = dueSoonCount > 0;
  const quotaRatio = useMemo(() => {
    if (maxLoans <= 0) return 0;
    return Math.min(1, Math.max(0, issuedCount / maxLoans));
  }, [issuedCount, maxLoans]);

  const quotaAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.timing(quotaAnim, {
      toValue: quotaRatio,
      duration: 420,
      easing: motion.easing,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [quotaAnim, quotaRatio]);

  // Keep feed tab in sync if auth state changes
  useEffect(() => {
    if (!hasPersonalFeed && activeFeedTab === 'forYou') {
      setActiveFeedTab('arrivals');
      feedTabSlide.setValue(1);
    }
  }, [hasPersonalFeed, activeFeedTab, feedTabSlide]);

  // Fetch SDI feed
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setFeedError('');
    getFeed(token, false, controller.signal)
      .then(page => {
        if (!controller.signal.aborted) setFeed(page);
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          setFeedError(
            e instanceof Error ? e.message : 'Unable to load recommendations.',
          );
        }
      });
    return () => controller.abort();
  }, [token, refresh]);

  // Fetch new arrivals
  useEffect(() => {
    let live = true;
    setLoading(true);
    getArrivals(1)
      .then(page => {
        if (live) setBooks(page.results.slice(0, 5));
      })
      .catch(() => {})
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [refresh]);

  function selectStat(key: StatKey) {
    if (key === activeStat) return;
    const nextIndex = STAT_KEYS.indexOf(key);
    setActiveStat(key);

    Animated.spring(statSlide, {
      toValue: nextIndex,
      useNativeDriver: true,
      ...motion.spring,
    }).start();

    detailFade.setValue(0.35);
    Animated.timing(detailFade, {
      toValue: 1,
      duration: motion.quick,
      easing: motion.easing,
      useNativeDriver: true,
    }).start();
  }

  function selectFeedTab(next: FeedTab) {
    if (next === activeFeedTab) return;
    setActiveFeedTab(next);

    Animated.spring(feedTabSlide, {
      toValue: next === 'forYou' ? 0 : 1,
      useNativeDriver: true,
      ...motion.spring,
    }).start();

    feedFade.setValue(0.4);
    Animated.timing(feedFade, {
      toValue: 1,
      duration: motion.quick,
      easing: motion.easing,
      useNativeDriver: true,
    }).start();
  }

  function changed(resource: PersonalizedResource) {
    if (['hidden', 'irrelevant'].includes(resource.preference)) {
      setUndo(resource);
    }
    setFeed(page =>
      page
        ? {
            ...page,
            results: page.results
              .map(row => (row.id === resource.id ? resource : row))
              .filter(
                row => !['hidden', 'irrelevant'].includes(row.preference),
              ),
          }
        : page,
    );
  }

  async function restore() {
    if (!undo || !token) return;
    try {
      await updateFeedback(token, undo, { preference: 'neutral' });
      setUndo(null);
      setRefresh(n => n + 1);
    } catch (e) {
      setFeedError(e instanceof Error ? e.message : 'Unable to undo.');
    }
  }

  const firstName =
    (user?.profile?.display_name as string) ||
    user?.name?.trim().split(' ')[0] ||
    'Reader';

  const statItemWidth = trayWidth > 8 ? (trayWidth - 8) / 4 : 0;
  const statTranslateX = statSlide.interpolate({
    inputRange: [0, 1, 2, 3],
    outputRange: [0, statItemWidth, statItemWidth * 2, statItemWidth * 3],
  });

  const feedTabWidth = tabBarWidth > 0 ? tabBarWidth / 2 : 0;
  const feedIndicatorX = feedTabSlide.interpolate({
    inputRange: [0, 1],
    outputRange: [0, feedTabWidth],
  });

  const quotaWidth = quotaAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  // Account standing indicator
  const standing = hasFine
    ? { label: 'Fine due', dot: colors.danger, bg: colors.coralSoft, text: colors.danger }
    : hasDueSoon
      ? { label: 'Due soon', dot: colors.gold, bg: colors.amberSoft, text: colors.gold }
      : { label: 'All clear', dot: colors.success, bg: colors.successSoft, text: colors.success };

  // Dynamic detail content inside the interactive hero card
  const activeDetail = useMemo(() => {
    switch (activeStat) {
      case 'issued':
        return {
          title:
            issuedCount > 0
              ? `${issuedCount} ${issuedCount === 1 ? 'book' : 'books'} currently issued`
              : 'No books currently issued',
          subtitle:
            maxLoans > 0
              ? `${Math.max(0, maxLoans - issuedCount)} borrowing ${maxLoans - issuedCount === 1 ? 'slot' : 'slots'} available`
              : 'View checkout history and active loans',
          cta: 'View loans',
          showQuota: maxLoans > 0,
        };
      case 'fine':
        return {
          title: hasFine
            ? `${formatRupees(fineAmount)} pending balance`
            : 'Zero pending library fine',
          subtitle: hasFine
            ? 'Clear dues at the Central Library circulation desk'
            : 'Your account is in good standing',
          cta: 'Fine details',
          showQuota: false,
        };
      case 'due':
        return {
          title: nextDueDate
            ? `Next return on ${nextDueDate}`
            : 'No upcoming return dates',
          subtitle: hasDueSoon
            ? `${dueSoonCount} ${dueSoonCount === 1 ? 'item is' : 'items are'} due soon`
            : 'Renew active loans before the due date',
          cta: 'Return dates',
          showQuota: false,
        };
      case 'holds':
        return {
          title:
            activeRequests > 0
              ? `${activeRequests} active ${activeRequests === 1 ? 'request' : 'requests'}`
              : 'No active holds or recalls',
          subtitle:
            activeRequests > 0
              ? 'We will alert you when a copy is ready for pickup'
              : 'Reserve checked-out titles from search',
          cta: 'My requests',
          showQuota: false,
        };
    }
  }, [
    activeStat,
    issuedCount,
    maxLoans,
    hasFine,
    fineAmount,
    nextDueDate,
    hasDueSoon,
    dueSoonCount,
    activeRequests,
  ]);

  const unreadCount = feed?.unread_count ?? 0;

  return (
    <View style={styles.fill}>
      {/* Sticky Minimal Top Bar */}
      <View style={[styles.topBar, { paddingTop: safe.top + 10 }]}>
        <View style={styles.topBarInner}>
          <View style={styles.brandGroup}>
            <Brand />
            <AppText variant="tiny" style={styles.campusSub}>
              IIT DELHI CENTRAL LIBRARY
            </AppText>
          </View>
          <View style={styles.topActions}>
            {onNotifications && (
              <Tactile
                accessibilityRole="button"
                accessibilityLabel={
                  unreadCount > 0
                    ? `Notifications, ${unreadCount} unread`
                    : 'Notifications'
                }
                onPress={onNotifications}
                style={styles.iconBtn}
              >
                <Icon name="alert" size={20} color={colors.ink} />
                {unreadCount > 0 && <View style={styles.notifDot} />}
              </Tactile>
            )}
            <Tactile
              accessibilityRole="button"
              accessibilityLabel="Open profile"
              onPress={() => onTab('Profile')}
              style={[styles.iconBtn, styles.profileBtn]}
            >
              <Icon name="user" size={19} color={colors.forest} />
            </Tactile>
          </View>
        </View>
        <Animated.View
          style={[styles.topBarDivider, { opacity: headerBorderOpacity }]}
        />
      </View>

      <Animated.ScrollView
        style={styles.fill}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
        refreshControl={
          <RefreshControl
            refreshing={loading && refresh > 0}
            onRefresh={() => setRefresh(x => x + 1)}
            tintColor={colors.forest}
            colors={[colors.forest]}
          />
        }
      >

        {/* Fast Search Bar */}
        <Tactile
          accessibilityRole="search"
          accessibilityLabel="Search books, articles and journals"
          onPress={onDiscovery}
          style={styles.searchBar}
        >
          <Icon name="search" size={18} color={colors.muted} />
          <AppText color="muted" style={styles.searchPlaceholder}>
            Search catalogue, journals, or authors
          </AppText>
        </Tactile>

        {/* Interactive Hero Library Desk Card */}
        <View style={[styles.heroCard, shadows.heroBook]}>
          <View style={styles.heroHeader}>
            <View style={styles.flex}>
              <AppText variant="caption" color="muted">
                {getGreeting()}
                {memberId ? `  ·  ${memberId}` : ''}
              </AppText>
              <AppText variant="title" style={styles.heroName} numberOfLines={1}>
                {firstName}
              </AppText>
            </View>
            {user && (
              <View style={[styles.statusBadge, { backgroundColor: standing.bg }]}>
                <View
                  style={[styles.statusDot, { backgroundColor: standing.dot }]}
                />
                <AppText
                  variant="caption"
                  style={[styles.statusText, { color: standing.text }]}
                >
                  {standing.label}
                </AppText>
              </View>
            )}
          </View>

          {user ? (
            <>
              {/* Interactive 4-Metric Segmented Strip */}
              <View
                style={styles.metricTray}
                onLayout={e => setTrayWidth(e.nativeEvent.layout.width)}
              >
                {statItemWidth > 0 && (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.metricThumb,
                      shadows.segmentThumb,
                      {
                        width: statItemWidth,
                        transform: [{ translateX: statTranslateX }],
                      },
                    ]}
                  />
                )}

                <Pressable
                  style={styles.metricCell}
                  onPress={() => selectStat('issued')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeStat === 'issued' }}
                >
                  <AppText
                    variant="cardTitle"
                    style={[
                      styles.metricNum,
                      activeStat === 'issued' && { color: colors.forest },
                    ]}
                  >
                    {maxLoans > 0 ? `${issuedCount}/${maxLoans}` : issuedCount}
                  </AppText>
                  <AppText
                    variant="tiny"
                    style={[
                      styles.metricLabel,
                      activeStat === 'issued' && styles.metricLabelActive,
                    ]}
                  >
                    ISSUED
                  </AppText>
                </Pressable>

                <Pressable
                  style={styles.metricCell}
                  onPress={() => selectStat('fine')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeStat === 'fine' }}
                >
                  <AppText
                    variant="cardTitle"
                    style={[
                      styles.metricNum,
                      hasFine
                        ? { color: colors.danger }
                        : activeStat === 'fine' && { color: colors.success },
                    ]}
                  >
                    {formatRupees(fineAmount)}
                  </AppText>
                  <AppText
                    variant="tiny"
                    style={[
                      styles.metricLabel,
                      activeStat === 'fine' && styles.metricLabelActive,
                    ]}
                  >
                    FINE
                  </AppText>
                </Pressable>

                <Pressable
                  style={styles.metricCell}
                  onPress={() => selectStat('due')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeStat === 'due' }}
                >
                  <AppText
                    variant="cardTitle"
                    numberOfLines={1}
                    style={[
                      styles.metricNum,
                      styles.metricDate,
                      hasDueSoon && { color: colors.gold },
                      !hasDueSoon &&
                        activeStat === 'due' && { color: colors.forest },
                    ]}
                  >
                    {nextDueDate || 'None'}
                  </AppText>
                  <AppText
                    variant="tiny"
                    style={[
                      styles.metricLabel,
                      activeStat === 'due' && styles.metricLabelActive,
                    ]}
                  >
                    DUE
                  </AppText>
                </Pressable>

                <Pressable
                  style={styles.metricCell}
                  onPress={() => selectStat('holds')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeStat === 'holds' }}
                >
                  <AppText
                    variant="cardTitle"
                    style={[
                      styles.metricNum,
                      activeStat === 'holds' && { color: colors.forest },
                    ]}
                  >
                    {activeRequests}
                  </AppText>
                  <AppText
                    variant="tiny"
                    style={[
                      styles.metricLabel,
                      activeStat === 'holds' && styles.metricLabelActive,
                    ]}
                  >
                    HOLDS
                  </AppText>
                </Pressable>
              </View>

              {/* Contextual Live Insight Drawer */}
              <Animated.View
                style={[styles.insightBox, { opacity: detailFade }]}
              >
                <View style={styles.insightRow}>
                  <View style={styles.flex}>
                    <AppText variant="bodyMedium" style={styles.insightTitle}>
                      {activeDetail.title}
                    </AppText>
                    <AppText variant="caption" color="muted">
                      {activeDetail.subtitle}
                    </AppText>
                  </View>
                  <Tactile
                    accessibilityRole="button"
                    onPress={() => onTab('Activity')}
                    style={styles.insightCta}
                  >
                    <AppText
                      variant="caption"
                      color="forest"
                      style={styles.ctaText}
                    >
                      {activeDetail.cta}
                    </AppText>
                    <Icon name="arrowRight" size={14} color={colors.forest} />
                  </Tactile>
                </View>

                {activeDetail.showQuota && (
                  <View style={styles.quotaTrack}>
                    <Animated.View
                      style={[
                        styles.quotaFill,
                        {
                          width: quotaWidth,
                          backgroundColor:
                            quotaRatio >= 0.9 ? colors.gold : colors.forest,
                        },
                      ]}
                    />
                  </View>
                )}
              </Animated.View>
            </>
          ) : (
            <View style={styles.guestBox}>
              <AppText color="muted" style={styles.guestCopy}>
                Sign in with your IIT Delhi account to track issued books, due
                dates, fines, and personalized research recommendations.
              </AppText>
              <Tactile
                accessibilityRole="button"
                onPress={() => onTab('Profile')}
                style={styles.signInBtn}
              >
                <AppText variant="button" color="surface">
                  Sign in to Library Account
                </AppText>
                <Icon name="arrowRight" size={17} color={colors.surface} />
              </Tactile>
            </View>
          )}
        </View>

        {/* Tactile 4-Icon Quick Dock */}
        <View style={styles.dock}>
          <Tactile
            accessibilityRole="button"
            onPress={onArrivals}
            style={styles.dockItem}
          >
            <View style={[styles.dockIcon, { backgroundColor: colors.pale }]}>
              <Icon name="library" size={21} color={colors.forest} />
            </View>
            <AppText variant="caption" style={styles.dockLabel} numberOfLines={1}>
              Arrivals
            </AppText>
          </Tactile>

          <Tactile
            accessibilityRole="button"
            onPress={onEbooks}
            style={styles.dockItem}
          >
            <View
              style={[styles.dockIcon, { backgroundColor: colors.successSoft }]}
            >
              <Icon name="book" size={21} color={colors.success} />
            </View>
            <AppText variant="caption" style={styles.dockLabel} numberOfLines={1}>
              E-books
            </AppText>
          </Tactile>

          <Tactile
            accessibilityRole="button"
            onPress={() => onTab('Activity')}
            style={styles.dockItem}
          >
            <View
              style={[styles.dockIcon, { backgroundColor: colors.amberSoft }]}
            >
              <Icon name="activity" size={21} color={colors.gold} />
            </View>
            <AppText variant="caption" style={styles.dockLabel} numberOfLines={1}>
              Activity
            </AppText>
          </Tactile>

          <Tactile
            accessibilityRole="button"
            onPress={() => onTab('Profile')}
            style={styles.dockItem}
          >
            <View
              style={[styles.dockIcon, { backgroundColor: colors.coralSoft }]}
            >
              <Icon name="card" size={21} color={colors.danger} />
            </View>
            <AppText variant="caption" style={styles.dockLabel} numberOfLines={1}>
              ID Card
            </AppText>
          </Tactile>
        </View>

        {/* Social-Style Feed Tabs */}
        {hasPersonalFeed ? (
          <View
            style={styles.feedTabs}
            onLayout={e => setTabBarWidth(e.nativeEvent.layout.width)}
          >
            <Pressable
              style={styles.feedTabBtn}
              onPress={() => selectFeedTab('forYou')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeFeedTab === 'forYou' }}
            >
              <AppText
                variant="bodyMedium"
                style={[
                  styles.feedTabLabel,
                  activeFeedTab === 'forYou' && styles.feedTabLabelActive,
                ]}
              >
                For you
              </AppText>
            </Pressable>

            <Pressable
              style={styles.feedTabBtn}
              onPress={() => selectFeedTab('arrivals')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeFeedTab === 'arrivals' }}
            >
              <AppText
                variant="bodyMedium"
                style={[
                  styles.feedTabLabel,
                  activeFeedTab === 'arrivals' && styles.feedTabLabelActive,
                ]}
              >
                New on shelves
              </AppText>
            </Pressable>

            {feedTabWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.feedTabIndicator,
                  {
                    width: feedTabWidth * 0.42,
                    left: feedTabWidth * 0.29,
                    transform: [{ translateX: feedIndicatorX }],
                  },
                ]}
              />
            )}
          </View>
        ) : (
          <View style={styles.plainFeedHeader}>
            <AppText variant="section">New on shelves</AppText>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onArrivals}
              style={styles.inlineLink}
            >
              <AppText variant="bodyMedium" color="forest">
                See all
              </AppText>
            </TouchableOpacity>
          </View>
        )}

        {/* Active Feed Content */}
        <Animated.View style={[styles.feedBody, { opacity: feedFade }]}>
          {hasPersonalFeed && activeFeedTab === 'forYou' && token && onResource ? (
            <>
              <View style={styles.feedMetaRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={onInterests}
                  style={styles.metaChip}
                >
                  <AppText variant="caption" color="forest" style={styles.ctaText}>
                    {feed?.has_interests ? 'Edit interests' : 'Choose interests'}
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={onForYou}
                  style={styles.inlineLink}
                >
                  <AppText variant="caption" color="muted">
                    See all
                  </AppText>
                  <Icon name="arrowRight" size={13} color={colors.muted} />
                </TouchableOpacity>
              </View>

              {!!feedError && (
                <AppText
                  color="danger"
                  accessibilityRole="alert"
                  style={styles.errorText}
                >
                  {feedError}
                </AppText>
              )}

              {undo && (
                <View style={styles.undoBar}>
                  <AppText variant="caption" color="muted">
                    Removed from your feed
                  </AppText>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={restore}
                    style={styles.undoAction}
                  >
                    <AppText variant="caption" color="forest" style={styles.ctaText}>
                      Undo
                    </AppText>
                  </TouchableOpacity>
                </View>
              )}

              {feed?.results.slice(0, 4).map((resource, index) => (
                <ResourceCard
                  key={resource.id}
                  resource={resource}
                  featured={index === 0}
                  token={token}
                  onOpen={onResource}
                  onChange={changed}
                />
              ))}

              {feed && !feed.results.length && (
                <View style={styles.emptyState}>
                  <AppText color="muted" style={styles.emptyText}>
                    {feed.indexing
                      ? 'Organizing the collection by subject. Check back shortly.'
                      : 'No close matches yet. Pick a broader topic to tune your feed.'}
                  </AppText>
                  {onInterests && (
                    <Tactile
                      accessibilityRole="button"
                      onPress={onInterests}
                      style={styles.emptyBtn}
                    >
                      <AppText variant="caption" color="forest" style={styles.ctaText}>
                        Tune interests
                      </AppText>
                    </Tactile>
                  )}
                </View>
              )}
            </>
          ) : (
            <>
              {hasPersonalFeed && (
                <View style={styles.feedMetaRow}>
                  <AppText variant="caption" color="muted">
                    Latest additions to the shelves
                  </AppText>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={onArrivals}
                    style={styles.inlineLink}
                  >
                    <AppText variant="caption" color="forest" style={styles.ctaText}>
                      See all
                    </AppText>
                    <Icon name="arrowRight" size={13} color={colors.forest} />
                  </TouchableOpacity>
                </View>
              )}

              {loading ? (
                <LoadingSkeleton rows={3} />
              ) : (
                books.map(book => (
                  <BookCard
                    key={book.id}
                    book={book}
                    onPress={() => onBook(book)}
                  />
                ))
              )}

              {!loading && !books.length && (
                <View style={styles.emptyState}>
                  <AppText color="muted">
                    No new arrivals right now. Pull down to refresh.
                  </AppText>
                </View>
              )}
            </>
          )}
        </Animated.View>

        {/* Clean Light Digital Collection Card */}
        <Tactile
          accessibilityRole="button"
          onPress={onEbooks}
          style={[styles.digitalCard, shadows.floatingCard]}
        >
          <View style={styles.digitalIconWrap}>
            <Icon name="book" size={24} color={colors.forest} />
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyMedium" style={styles.digitalTitle}>
              Digital Library & E-Journals
            </AppText>
            <AppText variant="caption" color="muted">
              Full-text e-books, databases, and IIT Delhi theses
            </AppText>
          </View>
          <Icon name="arrowRight" size={18} color={colors.forest} />
        </Tactile>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 112 },

  // Sticky Top Bar
  topBar: {
    backgroundColor: colors.cream,
    zIndex: 10,
  },
  topBarInner: {
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandGroup: {
    gap: 2,
  },
  campusSub: {
    color: colors.faint,
    letterSpacing: 0.8,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBtn: {
    backgroundColor: colors.pale,
    borderColor: colors.paleStrong,
  },
  notifDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  topBarDivider: {
    height: 1,
    backgroundColor: colors.line,
  },

  // Search Bar
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: spacing.md,
  },
  searchPlaceholder: {
    fontSize: 14,
  },

  // Interactive Hero Card
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  heroName: {
    marginTop: 2,
    color: colors.ink,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontWeight: '600',
  },

  // 4-Metric Segmented Strip
  metricTray: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 4,
    position: 'relative',
  },
  metricThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  metricNum: {
    fontSize: 17,
    lineHeight: 22,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  metricDate: {
    fontSize: 14,
  },
  metricLabel: {
    marginTop: 3,
    color: colors.faint,
    letterSpacing: 0.6,
  },
  metricLabelActive: {
    color: colors.muted,
  },

  // Hero Contextual Insight Box
  insightBox: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  insightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  insightTitle: {
    color: colors.ink,
    marginBottom: 2,
  },
  insightCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.pale,
  },
  ctaText: {
    fontWeight: '600',
  },
  quotaTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceMuted,
    marginTop: spacing.md,
    overflow: 'hidden',
  },
  quotaFill: {
    height: '100%',
    borderRadius: 3,
  },

  // Guest Hero Box
  guestBox: {
    gap: spacing.md,
  },
  guestCopy: {
    lineHeight: 20,
  },
  signInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.forest,
    borderRadius: radius.md,
    paddingVertical: 13,
  },

  // 4-Icon Quick Dock
  dock: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: spacing.xl,
  },
  dockItem: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 6,
    gap: 8,
  },
  dockIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockLabel: {
    color: colors.ink,
    fontWeight: '600',
  },

  // Social Feed Tabs
  feedTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    position: 'relative',
    marginBottom: spacing.md,
  },
  feedTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  feedTabLabel: {
    color: colors.muted,
  },
  feedTabLabelActive: {
    color: colors.ink,
    fontWeight: '700',
  },
  feedTabIndicator: {
    position: 'absolute',
    bottom: 0,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: colors.forest,
  },
  plainFeedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },

  // Feed Body & Controls
  feedBody: {
    minHeight: 160,
  },
  feedMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  metaChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.pale,
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  errorText: {
    marginBottom: spacing.sm,
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing.md,
  },
  undoAction: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.pale,
  },
  emptyState: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  emptyText: {
    lineHeight: 20,
  },
  emptyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.pale,
  },

  // Digital Library Banner (Clean Light Card)
  digitalCard: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.paleStrong,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  digitalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitalTitle: {
    color: colors.ink,
    marginBottom: 2,
  },
});