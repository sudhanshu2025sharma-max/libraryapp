import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { KohaBookDetailScreen } from '../discovery/KohaBookDetailScreen';
import { EbookDetailScreen } from '../../screens/EbookDetailScreen';
import { NewArrivalDetailScreen } from '../../screens/NewArrivalDetailScreen';
import { getEbookDetail, Ebook } from '../../data/ebooks';
import { getArrivalDetail, Arrival } from '../../data/newArrivals';
import { PersonalizedResource } from './data';
export function PersonalizedDetailScreen({
  resource,
  token,
  onBack,
  onWeb,
}: {
  resource: PersonalizedResource;
  token: string;
  onBack: () => void;
  onWeb: (url: string, title: string) => void;
}) {
  const [book, setBook] = useState<Ebook | Arrival | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (resource.kind === 'koha') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => listener.remove();
  }, [resource.kind, onBack]);
  useEffect(() => {
    let live = true;
    setBook(null);
    setError('');
    if (resource.kind !== 'koha') {
      const load =
        resource.kind === 'ebook'
          ? getEbookDetail(resource.source_id)
          : getArrivalDetail(resource.source_id);
      load
        .then(result => {
          if (live) setBook(result);
        })
        .catch(e => {
          if (live)
            setError(
              e instanceof Error ? e.message : 'Unable to load resource.',
            );
        });
    }
    return () => {
      live = false;
    };
  }, [resource.id, resource.kind, resource.source_id, retry]);
  if (resource.kind === 'koha')
    return (
      <KohaBookDetailScreen
        bookId={resource.source_id}
        token={token}
        onBack={onBack}
        onSignIn={onBack}
      />
    );
  if (book)
    return resource.kind === 'ebook' ? (
      <EbookDetailScreen book={book as Ebook} onBack={onBack} onOpen={onWeb} />
    ) : (
      <NewArrivalDetailScreen book={book as Arrival} onBack={onBack} />
    );
  return (
    <View style={styles.fill}>
      {error ? (
        <>
          <AppText color="danger" accessibilityRole="alert">
            {error}
          </AppText>
          <AppButton label="Try again" onPress={() => setRetry(n => n + 1)} />
        </>
      ) : (
        <ActivityIndicator />
      )}
      <AppButton label="Back" outline onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
});
