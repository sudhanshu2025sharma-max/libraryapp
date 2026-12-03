import React, { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { ResourceWebScreen } from './ResourceWebScreen';
import { AppText } from '../components/AppText';
import { BookCover } from '../components/BookCover';
import { DetailRow } from '../components/DetailRow';
import { EmptyState } from '../components/EmptyState';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { ScreenHeader } from '../components/ScreenHeader';
import { Arrival, ArrivalDetail, getArrivalDetail } from '../data/newArrivals';
import { colors, radius, spacing } from '../theme';

type Props = { book: Arrival; onBack: () => void };

export function NewArrivalDetailScreen({ book, onBack }: Props) {
  const safe = useSafeAreaInsets();
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArrivalDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    getArrivalDetail(book.id)
      .then(result => {
        if (live) setDetail(result);
      })
      .catch(cause => {
        if (live)
          setError(
            cause instanceof Error ? cause.message : 'Please try again.',
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [book.id]);

  function openLink(url: string) {
    if (!/^https?:\/\//i.test(url)) return;
    setWebUrl(url);
  }

  if (webUrl)
    return (
      <ResourceWebScreen
        url={webUrl}
        title={book.title}
        onClose={() => setWebUrl(null)}
      />
    );

  const item = detail || book;
  return (
    <ScrollView
      style={styles.fill}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.content,
        { paddingTop: safe.top + spacing.lg },
      ]}
    >
      <StatusBar backgroundColor={colors.cream} barStyle="dark-content" />
      <ScreenHeader
        title="Book details"
        subtitle="New arrival"
        onBack={onBack}
      />
      <View style={styles.hero}>
        <BookCover
          id={item.id}
          title={item.title}
          category={item.category}
          uri={item.cover_url}
          large
        />
        <AppText variant="tiny" color="moss" style={styles.eyebrow}>
          JUST ARRIVED
        </AppText>
        <AppText variant="section" style={styles.title}>
          {item.title}
        </AppText>
        <AppText color="muted">{item.author || 'Author unavailable'}</AppText>
      </View>
      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : error ? (
        <EmptyState title="Details unavailable" message={error} />
      ) : (
        detail && (
          <>
            <View style={styles.details}>
              <AppText variant="section" style={styles.detailsTitle}>
                About this book
              </AppText>
              <DetailRow label="Publisher" value={detail.publisher} />
              <DetailRow label="Published" value={detail.publication_year} />
              <DetailRow label="Edition" value={detail.edition} />
              <DetailRow label="ISBN" value={detail.isbn} />
              <DetailRow label="Call number" value={detail.call_number} />
              <DetailRow label="Location" value={detail.location} />
              <DetailRow
                label="Description"
                value={detail.physical_description}
              />
              <DetailRow label="Place" value={detail.place_of_publication} />
              <DetailRow label="Series" value={detail.series} />
              <DetailRow label="Barcode" value={detail.barcode} />
              <DetailRow
                label="Subject"
                value={detail.subjects || detail.category}
              />
              <DetailRow label="Notes" value={detail.general_note} />
              <DetailRow label="Index" value={detail.index_info} />
            </View>
            {!!detail.opac_url && (
              <AppButton
                label="View in library catalog"
                onPress={() => openLink(detail.opac_url)}
                style={styles.link}
              />
            )}
            {!!detail.publisher_url && (
              <AppButton
                label="Publisher details"
                onPress={() => openLink(detail.publisher_url)}
                outline
                style={styles.secondaryLink}
              />
            )}
          </>
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  hero: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.xl,
    alignItems: 'center',
    padding: spacing.xl,
    marginBottom: spacing.xl,
  },
  eyebrow: { letterSpacing: 1.8, marginTop: spacing.xl },
  title: { textAlign: 'center', marginVertical: spacing.sm },
  details: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
  },
  detailsTitle: { marginBottom: spacing.sm },
  link: { marginTop: spacing.xl },
  secondaryLink: { marginTop: spacing.md },
});
