import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE, ApiError } from '../../api';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { DetailRow } from '../../components/DetailRow';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ResourceWebScreen } from '../../screens/ResourceWebScreen';
import { colors, radius, spacing } from '../../theme';
import { CopyAvailabilityPanel } from './CopyAvailabilityPanel';
import {
  CopyAvailability,
  getKohaBook,
  getKohaBookAvailability,
  KohaBookDetail,
} from './data';

export function KohaBookDetailScreen({
  bookId,
  token,
  onBack,
  onSignIn,
}: {
  bookId: number;
  token?: string;
  onBack: () => void;
  onSignIn: () => void;
}) {
  const safe = useSafeAreaInsets();
  const [book, setBook] = useState<KohaBookDetail | null>(null);
  const [error, setError] = useState('');
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [availability, setAvailability] = useState<CopyAvailability>();
  const [checking, setChecking] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [limited, setLimited] = useState(false);
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const active = useRef<AbortController | null>(null);

  const checkCopies = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setChecking(true);
    setCopyError('');
    setLimited(false);
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await getKohaBookAvailability(
        bookId,
        controller.signal,
        token,
      );
      if (!controller.signal.aborted) setAvailability(result);
    } catch (cause) {
      if (active.current === controller) {
        setCopyError(
          cause instanceof Error && !controller.signal.aborted
            ? cause.message
            : 'Copy status could not be checked. Please try again.',
        );
        setLimited(cause instanceof ApiError && cause.status === 429);
      }
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        setChecking(false);
        active.current = null;
      }
    }
  }, [bookId, token]);

  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    setLoading(true);
    setError('');
    setBook(null);
    setFailedCover(null);
    setAvailability(undefined);
    const timeout = setTimeout(() => {
      controller.abort();
      if (live) {
        setLoading(false);
        setError('Book details could not be loaded. Please try again.');
      }
    }, 12000);
    getKohaBook(bookId, controller.signal, token)
      .then(result => {
        if (!controller.signal.aborted) {
          setBook(result);
          checkCopies();
        }
      })
      .catch(cause => {
        if (!live) return;
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : 'Book details could not be loaded.',
          );
        else setError('Book details could not be loaded. Please try again.');
      })
      .finally(() => {
        clearTimeout(timeout);
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      controller.abort();
      active.current?.abort();
      active.current = null;
      clearTimeout(timeout);
    };
  }, [bookId, token, retry, checkCopies]);

  useEffect(() => {
    if (webUrl) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => handler.remove();
  }, [onBack, webUrl]);

  if (webUrl && book)
    return (
      <ResourceWebScreen
        url={webUrl}
        title={book.title || 'Library resource'}
        onClose={() => setWebUrl(null)}
      />
    );
  const detail = (key: string) => {
    const value = book?.details[key];
    return Array.isArray(value)
      ? value.join('; ')
      : typeof value === 'boolean'
      ? undefined
      : value;
  };
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: safe.top + spacing.md,
          paddingBottom: safe.bottom + spacing.xl,
        },
      ]}
    >
      <ScreenHeader
        title="Book details"
        subtitle="Koha catalogue"
        onBack={onBack}
      />
      {loading ? (
        <ActivityIndicator
          accessibilityLabel="Loading book details"
          color={colors.forest}
        />
      ) : error ? (
        <EmptyState
          icon="!"
          title="Book details unavailable"
          message={error}
          actionLabel="Try again"
          onAction={() => setRetry(value => value + 1)}
        />
      ) : (
        book && (
          <>
            <View style={styles.hero}>
              <View style={styles.cover}>
                {book.cover_url && failedCover !== book.cover_url ? (
                  <Image
                    accessibilityLabel={`Cover of ${book.title || 'book'}`}
                    source={{
                      uri: `${API_BASE.replace(/\/api$/, '')}${book.cover_url}`,
                    }}
                    style={styles.coverImage}
                    resizeMode="contain"
                    onError={() => setFailedCover(book.cover_url || null)}
                  />
                ) : (
                  <Icon name="book" size={54} color={colors.forest} />
                )}
              </View>
              <AppText variant="tiny" color="moss">
                LIBRARY COLLECTION
              </AppText>
              <AppText variant="section" style={styles.title}>
                {book.title || 'Title not supplied'}
              </AppText>
              {detail('subtitle') ? (
                <AppText color="muted">{detail('subtitle')}</AppText>
              ) : null}
              {book.authors.length > 0 && (
                <AppText variant="bodyMedium" style={styles.author}>
                  {book.authors.join('; ')}
                </AppText>
              )}
              <AppText variant="caption" color="muted">
                {[book.resource_type, book.year].filter(Boolean).join(' · ')}
              </AppText>
            </View>
            <CopyAvailabilityPanel value={availability} checking={checking} />
            {copyError ? (
              <AppText
                accessibilityRole="alert"
                color="danger"
                style={styles.message}
              >
                {copyError}
              </AppText>
            ) : null}
            <AppButton
              label={limited ? 'Sign in' : 'Refresh availability'}
              busy={checking}
              disabled={checking}
              onPress={limited ? onSignIn : checkCopies}
              outline
            />
            <View style={styles.metadata}>
              <AppText variant="section" style={styles.section}>
                About this book
              </AppText>
              <DetailRow label="Publisher" value={book.publisher} />
              <DetailRow label="Published" value={book.year} />
              <DetailRow label="Edition" value={detail('edition_statement')} />
              <DetailRow label="ISBN" value={book.isbns.join(', ')} />
              <DetailRow label="ISSN" value={book.issns.join(', ')} />
              <DetailRow label="Place" value={detail('publication_place')} />
              <DetailRow label="Pages" value={detail('pages')} />
              <DetailRow label="Size" value={detail('material_size')} />
              <DetailRow
                label="Series"
                value={detail('series_title') || detail('collection_title')}
              />
              <DetailRow
                label="Volume"
                value={detail('volume') || detail('collection_volume')}
              />
              <DetailRow label="Language" value={detail('language')} />
              <DetailRow label="Subjects" value={detail('subjects')} />
              {book.description ? (
                <>
                  <AppText variant="cardTitle" style={styles.section}>
                    Description
                  </AppText>
                  <AppText color="muted">{book.description}</AppText>
                </>
              ) : null}
            </View>
            {book.url ? (
              <AppButton
                label="Open resource"
                onPress={() => setWebUrl(book.url)}
                style={styles.message}
              />
            ) : null}
            <AppText variant="caption" color="muted" style={styles.message}>
              Catalogue record {book.koha_id}
              {book.indexed_at
                ? ` · Book information saved ${new Date(
                    book.indexed_at,
                  ).toLocaleDateString('en-IN')}`
                : ''}
            </AppText>
          </>
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: spacing.xl },
  hero: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  coverImage: { width: 144, height: 216 },
  cover: {
    height: 216,
    width: 144,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pale,
    borderRadius: radius.lg,
    marginBottom: spacing.md,
  },
  title: { marginTop: spacing.sm },
  author: { marginVertical: spacing.sm },
  metadata: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.xl,
  },
  section: { marginVertical: spacing.md },
  message: { marginTop: spacing.lg },
});
