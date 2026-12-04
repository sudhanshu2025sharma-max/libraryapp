import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  RefreshControl,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { colors, radius, spacing, typography } from '../../theme';
import { DiscoveryResource } from './data';
import { useDiscovery } from './useDiscovery';
import { API_BASE } from '../../api';
import { KohaBookDetailScreen } from './KohaBookDetailScreen';

export const STALE_MESSAGE =
  'Showing cached catalogue results. Data may not be current.';

function ResourceCard({
  item,
  checking,
  onSelect,
}: {
  item: DiscoveryResource;
  checking: boolean;
  onSelect: (item: DiscoveryResource) => void;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const status = item.availability;
  const label = status?.stale
    ? 'Availability not confirmed'
    : status?.label ||
      (checking ? 'Checking availability…' : 'Availability not confirmed');
  return (
    <TouchableOpacity
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`View details for ${item.title || 'book'}`}
      disabled={!item.koha_id}
      onPress={() => onSelect(item)}
    >
      <View style={styles.cover}>
        {item.cover_url && failedUri !== item.cover_url ? (
          <Image
            source={{
              uri: `${API_BASE.replace(/\/api$/, '')}${item.cover_url}`,
            }}
            style={styles.coverImage}
            resizeMode="contain"
            onError={() => setFailedUri(item.cover_url || null)}
          />
        ) : (
          <Icon name="book" size={28} color={colors.muted} />
        )}
      </View>
      <View style={styles.cardBody}>
        <AppText variant="cardTitle" numberOfLines={3}>
          {item.title || 'Title not supplied'}
        </AppText>
        {item.authors.length > 0 && (
          <AppText color="muted" numberOfLines={2}>
            {item.authors.join('; ')}
          </AppText>
        )}
        <AppText
          variant="caption"
          color={
            status?.status === 'available' && !status.stale ? 'forest' : 'muted'
          }
        >
          {label}
        </AppText>
      </View>
    </TouchableOpacity>
  );
}

export function DiscoveryScreen({
  onBack,
  onSignIn,
  token,
}: {
  onBack: () => void;
  onSignIn: () => void;
  token?: string;
}) {
  const safe = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState(1);
  const [validation, setValidation] = useState('');
  const [selectedBook, setSelectedBook] = useState<number | null>(null);
  const { data, loading, checkingAvailability, error, load, clear } =
    useDiscovery(token);

  if (selectedBook !== null)
    return (
      <KohaBookDetailScreen
        bookId={selectedBook}
        token={token}
        onBack={() => setSelectedBook(null)}
        onSignIn={onSignIn}
      />
    );

  function submit() {
    const query = draft.normalize('NFKC').trim().replace(/\s+/g, ' ');
    const hasControl = [...query].some(
      char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    );
    if (query.length < 2 || query.length > 200 || hasControl) {
      setValidation('Enter a search between 2 and 200 characters.');
      return;
    }
    Keyboard.dismiss();
    setValidation('');
    setSubmitted(query);
    setPage(1);
    load(query, 1);
  }

  function move(next: number) {
    setPage(next);
    load(submitted, next);
  }

  return (
    <View style={[styles.fill, { paddingTop: safe.top + spacing.md }]}>
      <View style={styles.header}>
        <ScreenHeader
          title="Library Discovery"
          onBack={onBack}
          subtitle="Search the library catalogue"
        />
        <View style={styles.search}>
          <Icon name="search" color={colors.muted} size={20} />
          <TextInput
            accessibilityLabel="Search library resources"
            placeholder="Search title, author, publisher or ISBN"
            placeholderTextColor={colors.faint}
            value={draft}
            onChangeText={value => {
              setDraft(value);
              setValidation('');
            }}
            onSubmitEditing={submit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            style={styles.input}
          />
          {draft.length > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={12}
              onPress={() => {
                setDraft('');
                setSubmitted('');
                setPage(1);
                setValidation('');
                clear();
              }}
            >
              <Icon name="close" size={20} color={colors.muted} />
            </TouchableOpacity>
          )}
        </View>
        {validation ? (
          <AppText
            color="danger"
            accessibilityRole="alert"
            style={styles.validation}
          >
            {validation}
          </AppText>
        ) : null}
        <AppButton
          label="Search"
          onPress={submit}
          disabled={loading && draft.trim() === submitted}
        />
      </View>
      <FlatList
        data={data?.results || []}
        keyExtractor={(item, index) => `${item.id}:${index}`}
        renderItem={({ item }) => (
          <ResourceCard
            item={item}
            checking={checkingAvailability}
            onSelect={selected => {
              if (selected.koha_id) setSelectedBook(selected.koha_id);
            }}
          />
        )}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.results,
          { paddingBottom: safe.bottom + spacing.xl },
        ]}
        refreshControl={
          submitted && !error?.limited ? (
            <RefreshControl
              refreshing={loading}
              onRefresh={() => load(submitted, page, true)}
              tintColor={colors.forest}
            />
          ) : undefined
        }
        ListHeaderComponent={
          <>
            {data?.meta.syncing && (
              <View style={styles.banner}>
                <AppText color="moss">
                  More books are being added to the catalogue. Search results
                  will expand as they become available.
                </AppText>
              </View>
            )}
            {data?.meta.stale && (
              <View accessibilityRole="alert" style={styles.banner}>
                <Icon name="alert" size={20} color={colors.moss} />
                <AppText style={styles.bannerText} color="moss">
                  {STALE_MESSAGE}
                </AppText>
              </View>
            )}
            {data && (
              <View style={styles.resultHeading}>
                <AppText variant="bodyMedium">
                  {data.total.toLocaleString('en-IN')} results
                </AppText>
              </View>
            )}
          </>
        }
        ListEmptyComponent={
          loading ? (
            <View
              accessibilityLabel="Searching library resources"
              style={styles.loading}
            >
              <ActivityIndicator color={colors.forest} />
              <AppText color="muted">Searching the library…</AppText>
            </View>
          ) : error ? (
            <EmptyState
              icon="!"
              title={
                error.limited ? 'Please wait a moment' : 'Discovery unavailable'
              }
              message={error.message}
              actionLabel={error.limited ? 'Sign in' : 'Try again'}
              onAction={
                error.limited ? onSignIn : () => load(submitted, page, true)
              }
            />
          ) : (
            <EmptyState
              icon="⌕"
              title={
                submitted
                  ? 'No resources found'
                  : 'Where will your curiosity lead?'
              }
              message={
                submitted
                  ? 'Try a different keyword or a broader search.'
                  : 'Find books and journals by title, author, publisher or ISBN. Guest access is welcome.'
              }
            />
          )
        }
        ListFooterComponent={
          data && data.pagination.total_pages > 0 ? (
            <View style={styles.pagination}>
              <AppButton
                label="Previous"
                outline
                disabled={!data.pagination.has_previous || loading}
                onPress={() => move(page - 1)}
                style={styles.pageButton}
              />
              <AppText variant="caption" color="muted" style={styles.pageCount}>
                Page {data.page} of{' '}
                {data.pagination.total_pages.toLocaleString('en-IN')}
              </AppText>
              <AppButton
                label="Next"
                outline
                disabled={!data.pagination.has_next || loading}
                onPress={() => move(page + 1)}
                style={styles.pageButton}
              />
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    marginBottom: spacing.md,
  },
  input: {
    flex: 1,
    minHeight: 56,
    fontSize: typography.body.fontSize,
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  validation: { marginBottom: spacing.md },
  results: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: spacing.md,
  },
  cover: {
    width: 66,
    height: 96,
    backgroundColor: colors.pale,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: { width: 66, height: 96 },
  cardBody: { flex: 1, gap: spacing.sm, justifyContent: 'center' },
  resourceType: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  detailsButton: { marginTop: spacing.lg },
  cardTitle: { marginTop: spacing.md, marginBottom: spacing.sm },
  metadata: { marginTop: spacing.sm },
  availability: {
    backgroundColor: colors.pale,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  copyDetails: { marginTop: spacing.xs },
  description: { marginTop: spacing.md },
  resourceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    minHeight: 44,
  },
  banner: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.pale,
    borderRadius: radius.md,
    marginBottom: spacing.lg,
  },
  bannerText: { flex: 1 },
  resultHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  loading: { padding: spacing.xxxl, alignItems: 'center', gap: spacing.lg },
  pagination: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    marginVertical: spacing.lg,
  },
  pageButton: { paddingHorizontal: spacing.md },
  pageCount: { flex: 1, textAlign: 'center' },
});
