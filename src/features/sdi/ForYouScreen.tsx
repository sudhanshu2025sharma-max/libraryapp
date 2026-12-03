import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  RefreshControl,
  FlatList,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { AppButton } from '../../components/AppButton';
import { Icon } from '../../components/Icon';
import { colors } from '../../theme';
import {
  FeedPage,
  getFeed,
  PersonalizedResource,
  updateFeedback,
} from './data';
import { ResourceCard } from './ResourceCard';
export function ForYouScreen({
  token,
  onBack,
  onOpen,
  onInterests,
  onNotifications,
}: {
  token: string;
  onBack: () => void;
  onOpen: (resource: PersonalizedResource) => void;
  onInterests: () => void;
  onNotifications: () => void;
}) {
  const safe = useSafeAreaInsets();
  const [saved, setSaved] = useState(false);
  const [format, setFormat] = useState<'all' | 'ebook' | 'library'>('all');
  const [explainer, setExplainer] = useState(false);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => listener.remove();
  }, [onBack]);
  const [page, setPage] = useState<FeedPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [undo, setUndo] = useState<PersonalizedResource | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timeout = setTimeout(() => {
      controller.abort();
      setLoading(false);
      setError('Recommendations took too long to load. Please try again.');
    }, 12000);
    getFeed(token, saved, controller.signal, offset)
      .then(result => {
        if (!controller.signal.aborted)
          setPage(previous =>
            saved && offset && previous
              ? { ...result, results: [...previous.results, ...result.results] }
              : result,
          );
      })
      .catch(e => {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : 'Unable to load resources.',
          );
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [token, saved, refresh, offset]);
  function changed(resource: PersonalizedResource) {
    if (
      resource.preference === 'hidden' ||
      resource.preference === 'irrelevant'
    ) {
      setUndo(resource);
      setPage(p =>
        p
          ? { ...p, results: p.results.filter(row => row.id !== resource.id) }
          : p,
      );
    } else {
      setPage(p =>
        p
          ? {
              ...p,
              results: p.results
                .map(row => (row.id === resource.id ? resource : row))
                .filter(row => !saved || row.saved),
            }
          : p,
      );
    }
  }
  async function restore() {
    if (!undo) return;
    try {
      await updateFeedback(token, undo, { preference: 'neutral' });
      setUndo(null);
      setOffset(0);
      setRefresh(n => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to undo.');
    }
  }
  const visible = (page?.results || []).filter(
    resource =>
      format === 'all' ||
      (format === 'ebook'
        ? resource.kind === 'ebook'
        : resource.kind !== 'ebook'),
  );
  function switchShelf(value: boolean) {
    if (value === saved) return;
    setSaved(value);
    setOffset(0);
    setPage(null);
    setUndo(null);
    setFormat('all');
  }
  function reload() {
    setOffset(0);
    setRefresh(n => n + 1);
  }
  const header = (
    <View>
      <View style={styles.introduction}>
        <AppText variant="tiny" color="moss" style={styles.eyebrow}>
          {saved ? 'YOUR READING SHELF' : 'DISCOVER SOMETHING THAT CONNECTS'}
        </AppText>
        <AppText
          variant="title"
          accessibilityRole="header"
          style={styles.headline}
        >
          {saved ? 'Good ideas, kept close.' : 'Find your next idea.'}
        </AppText>
        <AppText color="muted" style={styles.subtitle}>
          {saved
            ? 'The resources you want to come back to.'
            : 'Reading shaped by the subjects you follow.'}
        </AppText>
      </View>
      <View style={styles.tabs}>
        {[false, true].map(value => (
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: saved === value }}
            key={String(value)}
            onPress={() => switchShelf(value)}
            style={styles.tab}
          >
            <Icon
              name={value ? 'book' : 'library'}
              size={17}
              color={saved === value ? colors.ink : colors.muted}
            />
            <AppText
              color={saved === value ? 'ink' : 'muted'}
              variant="bodyMedium"
            >
              {value ? 'Saved' : 'For you'}
            </AppText>
            {saved === value && <View style={styles.tabIndicator} />}
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="How recommendations work"
          onPress={() => setExplainer(true)}
          style={styles.help}
        >
          <AppText color="moss" variant="caption">
            How it works
          </AppText>
        </TouchableOpacity>
      </View>
      <View style={styles.formats}>
        {(
          [
            ['all', 'All formats'],
            ['ebook', 'E-books'],
            ['library', 'Library collection'],
          ] as const
        ).map(([value, text]) => (
          <TouchableOpacity
            key={value}
            accessibilityRole="button"
            accessibilityLabel={text}
            accessibilityState={{ selected: format === value }}
            onPress={() => setFormat(value)}
            style={[styles.format, format === value && styles.formatActive]}
          >
            <AppText
              variant="caption"
              color={format === value ? 'surface' : 'muted'}
            >
              {text}
            </AppText>
          </TouchableOpacity>
        ))}
      </View>
      {!saved && page && !page.has_interests && (
        <View style={styles.interestsPrompt}>
          <Icon name="edit" size={21} color={colors.forest} />
          <View style={styles.flex}>
            <AppText variant="bodyMedium">Make this space yours</AppText>
            <AppText color="muted" variant="caption">
              Choose subjects for more relevant reading.
            </AppText>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Choose interests"
            onPress={onInterests}
            style={styles.roundAction}
          >
            <Icon name="arrowRight" size={21} color={colors.forest} />
          </TouchableOpacity>
        </View>
      )}
      {!!error && !!page && (
        <View style={styles.inlineError}>
          <AppText color="danger" accessibilityRole="alert">
            {error}
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={reload}
            style={styles.help}
          >
            <AppText color="forest">Retry</AppText>
          </TouchableOpacity>
        </View>
      )}
      {!!visible.length && (
        <View style={styles.sectionHeading}>
          <AppText variant="cardTitle">
            {saved ? 'On your shelf' : 'Selected for you'}
          </AppText>
          <AppText color="muted" variant="caption">
            {visible.length} {visible.length === 1 ? 'resource' : 'resources'}
          </AppText>
        </View>
      )}
    </View>
  );
  const empty =
    loading && !page ? (
      <View
        accessibilityLabel="Loading recommendations"
        style={styles.skeleton}
      >
        {[0, 1, 2].map(index => (
          <View key={index} style={styles.skeletonRow}>
            <View style={styles.skeletonCover} />
            <View style={styles.flex}>
              <View style={styles.skeletonShort} />
              <View style={styles.skeletonLine} />
              <View style={styles.skeletonLine} />
              <View style={styles.skeletonShort} />
            </View>
          </View>
        ))}
      </View>
    ) : error && !page ? (
      <View style={styles.empty}>
        <Icon name="library" size={32} color={colors.moss} />
        <AppText variant="section">Your shelf couldn’t load</AppText>
        <AppText color="danger" accessibilityRole="alert">
          {error}
        </AppText>
        <AppButton label="Try again" outline onPress={reload} />
      </View>
    ) : (
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <Icon
            name={saved ? 'book' : 'search'}
            size={34}
            color={colors.forest}
          />
        </View>
        <AppText variant="section" style={styles.center}>
          {format !== 'all'
            ? 'Nothing in this format yet'
            : saved
            ? 'Room for your next idea'
            : page?.indexing
            ? 'Putting your library together'
            : 'Let’s find your starting point'}
        </AppText>
        <AppText color="muted" style={styles.emptyCopy}>
          {format !== 'all'
            ? 'There are no resources in this format in the current selection. Try All formats.'
            : saved
            ? 'Tap Save on a resource to keep it here for later.'
            : page?.indexing
            ? 'We’re connecting the collection to subjects. Your interests are saved.'
            : 'Try a broader subject to discover more from the collection.'}
        </AppText>
        {format !== 'all' ? (
          <AppButton
            label="Show all formats"
            outline
            onPress={() => setFormat('all')}
          />
        ) : !saved && !page?.indexing ? (
          <AppButton
            label="Explore your interests"
            outline
            onPress={onInterests}
          />
        ) : null}
      </View>
    );
  return (
    <View style={styles.fill}>
      <View style={[styles.navigation, { paddingTop: safe.top + 8 }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={styles.navButton}
        >
          <Icon name="arrowLeft" size={22} />
        </TouchableOpacity>
        <AppText variant="bodyMedium" style={styles.navTitle}>
          Your library
        </AppText>
        <View style={styles.navActions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Edit interests"
            onPress={onInterests}
            style={styles.navButton}
          >
            <Icon name="edit" size={20} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              page?.unread_count
                ? `${page.unread_count} unread alerts`
                : 'Open alerts'
            }
            onPress={onNotifications}
            style={styles.navButton}
          >
            <Icon name="alert" size={21} />
            {!!page?.unread_count && <View style={styles.badge} />}
          </TouchableOpacity>
        </View>
      </View>
      <FlatList
        data={visible}
        keyExtractor={resource => resource.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item, index }) => (
          <View>
            {index === 1 && !saved && (
              <View style={styles.continueHeading}>
                <AppText variant="cardTitle">Keep exploring</AppText>
                <AppText color="muted" variant="caption">
                  More from your interests
                </AppText>
              </View>
            )}
            <ResourceCard
              resource={item}
              token={token}
              onOpen={onOpen}
              onChange={changed}
              featured={!saved && index === 0}
            />
          </View>
        )}
        ListFooterComponent={
          saved && page?.next_offset != null ? (
            <View style={styles.loadMore}>
              {loading ? (
                <ActivityIndicator color={colors.forest} />
              ) : (
                <AppButton
                  label="More saved resources"
                  outline
                  onPress={() => setOffset(page.next_offset!)}
                />
              )}
            </View>
          ) : null
        }
        initialNumToRender={4}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: safe.bottom + (undo ? 100 : 32) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading && !!page && !offset}
            onRefresh={reload}
            tintColor={colors.forest}
          />
        }
      />
      {undo && (
        <View style={[styles.undo, { bottom: Math.max(safe.bottom, 12) }]}>
          <Icon name="check" size={18} color="white" />
          <AppText color="surface" variant="caption" style={styles.flex}>
            Removed from your recommendations
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={restore}
            style={styles.undoAction}
          >
            <AppText color="surface" variant="bodyMedium">
              Undo
            </AppText>
          </TouchableOpacity>
        </View>
      )}
      <Modal
        visible={explainer}
        transparent
        animationType="slide"
        onRequestClose={() => setExplainer(false)}
      >
        <View style={styles.scrim}>
          <View
            style={[
              styles.explainer,
              { paddingBottom: Math.max(safe.bottom, 24) },
            ]}
          >
            <View style={styles.explainerHeader}>
              <AppText variant="section" style={styles.flex}>
                Reading that connects
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close explanation"
                onPress={() => setExplainer(false)}
                style={styles.navButton}
              >
                <Icon name="close" size={20} />
              </TouchableOpacity>
            </View>
            {[
              [
                '01',
                'Your interests lead',
                'Your selected subjects and research areas are the starting point.',
              ],
              [
                '02',
                'The catalogue makes the connection',
                'Titles, subject headings and descriptions help us find related resources.',
              ],
              [
                '03',
                'Your feedback shapes the shelf',
                'Save, More like this and Not relevant help adjust the selection.',
              ],
            ].map(([number, title, copy]) => (
              <View key={number} style={styles.explainerRow}>
                <AppText
                  color="forest"
                  variant="caption"
                  style={styles.stepNumber}
                >
                  {number}
                </AppText>
                <View style={styles.flex}>
                  <AppText variant="bodyMedium">{title}</AppText>
                  <AppText color="muted" style={styles.stepCopy}>
                    {copy}
                  </AppText>
                </View>
              </View>
            ))}
            <AppText color="muted" variant="caption">
              Broader-subject suggestions are labelled. Borrowing history is not
              currently used to rank this feed.
            </AppText>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  flex: { flex: 1 },
  navigation: {
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
  },
  navButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: { flex: 1, fontSize: 15 },
  navActions: { flexDirection: 'row', gap: 2 },
  badge: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: colors.surface,
  },
  content: { paddingHorizontal: 20 },
  introduction: { paddingTop: 26, paddingBottom: 22 },
  eyebrow: { letterSpacing: 1.5, fontSize: 9 },
  headline: {
    fontSize: 31,
    lineHeight: 38,
    letterSpacing: -0.8,
    marginTop: 10,
  },
  subtitle: { marginTop: 8, fontSize: 14, lineHeight: 21 },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: colors.line,
    gap: 22,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 50,
    position: 'relative',
    paddingHorizontal: 2,
  },
  tabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.forest,
  },
  help: { marginLeft: 'auto', minHeight: 44, justifyContent: 'center' },
  formats: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 16,
    paddingBottom: 20,
    flexWrap: 'wrap',
  },
  format: {
    minHeight: 44,
    paddingHorizontal: 13,
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  formatActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  sectionHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  continueHeading: { marginTop: 12, marginBottom: 16, gap: 4 },
  interestsPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.pale,
    padding: 14,
    borderRadius: 16,
    marginBottom: 20,
  },
  roundAction: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineError: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: colors.coralSoft,
    gap: 4,
    marginBottom: 16,
  },
  skeleton: { gap: 14 },
  skeletonRow: {
    flexDirection: 'row',
    gap: 16,
    padding: 18,
    backgroundColor: colors.surface,
    borderRadius: 18,
  },
  skeletonCover: {
    width: 74,
    height: 108,
    borderRadius: 5,
    backgroundColor: colors.line,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.line,
    marginTop: 12,
  },
  skeletonShort: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.line,
    width: '55%',
    marginTop: 10,
  },
  empty: { paddingVertical: 30, alignItems: 'center', gap: 16 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pale,
    marginBottom: 5,
  },
  center: { textAlign: 'center' },
  emptyCopy: { textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },
  loadMore: { marginTop: 10, marginBottom: 16 },
  undo: {
    position: 'absolute',
    left: 16,
    right: 16,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 16,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 5,
  },
  undoAction: {
    minWidth: 48,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shade },
  explainer: {
    backgroundColor: colors.surface,
    padding: 24,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 20,
  },
  explainerHeader: { flexDirection: 'row', alignItems: 'center' },
  explainerRow: { flexDirection: 'row', gap: 14 },
  stepNumber: { paddingTop: 3, width: 22 },
  stepCopy: { marginTop: 5, fontSize: 13, lineHeight: 20 },
});
