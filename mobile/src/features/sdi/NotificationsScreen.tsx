import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../api';
import { AppText } from '../../components/AppText';
import { AppButton } from '../../components/AppButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { colors } from '../../theme';
import { Notice, PersonalizedResource } from './data';
import { ResourceCard } from './ResourceCard';
export function NotificationsScreen({
  token,
  onBack,
  onOpen,
  onPreferences,
}: {
  token: string;
  onBack: () => void;
  onOpen: (resource: PersonalizedResource) => void;
  onPreferences: () => void;
}) {
  const safe = useSafeAreaInsets();
  const [notes, setNotes] = useState<Notice[]>([]);
  const [focused, setFocused] = useState<number | null>(null);
  const [resources, setResources] = useState<PersonalizedResource[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (focused !== null) setFocused(null);
      else onBack();
      return true;
    });
    return () => listener.remove();
  }, [focused, onBack]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timeout = setTimeout(() => {
      controller.abort();
      setLoading(false);
      setError('Alerts took too long to load. Please try again.');
    }, 12000);
    const path =
      focused === null
        ? '/sdi/notifications/'
        : `/sdi/notifications/${focused}/?offset=${offset}`;
    api<{
      results: Notice[] | PersonalizedResource[];
      next_offset?: number | null;
    }>(path, { signal: controller.signal }, token)
      .then(result => {
        if (controller.signal.aborted) return;
        if (focused === null) setNotes(result.results as Notice[]);
        else {
          setResources(rows =>
            offset
              ? [...rows, ...(result.results as PersonalizedResource[])]
              : (result.results as PersonalizedResource[]),
          );
          setNext(result.next_offset ?? null);
        }
      })
      .catch(e => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Unable to load alerts.');
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [token, focused, offset, retry]);
  async function open(note: Notice) {
    try {
      await api(`/sdi/notifications/${note.id}/`, { method: 'PATCH' }, token);
      setNotes(rows =>
        rows.map(row => (row.id === note.id ? { ...row, read: true } : row)),
      );
      setOffset(0);
      setResources([]);
      setFocused(note.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open alert.');
    }
  }
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[styles.content, { paddingTop: safe.top + 20 }]}
    >
      <ScreenHeader
        title={focused === null ? 'Your alerts' : 'New in your interests'}
        subtitle="New library resources, grouped together"
        onBack={() => (focused === null ? onBack() : setFocused(null))}
      />
      {error && (
        <View style={styles.card}>
          <AppText color="danger" accessibilityRole="alert">
            {error}
          </AppText>
          <AppButton
            outline
            label="Try again"
            onPress={() => setRetry(n => n + 1)}
          />
        </View>
      )}
      {focused === null ? (
        <>
          {!loading && !notes.length && (
            <View style={styles.card}>
              <AppText variant="cardTitle">You’re up to date</AppText>
              <AppText color="muted">
                Matching new acquisitions appear here when SDI alerts are
                enabled. Existing catalogue records don’t create alerts.
              </AppText>
              <AppButton
                outline
                label="Manage alert preferences"
                onPress={onPreferences}
              />
            </View>
          )}
          {notes.map(note => (
            <TouchableOpacity
              key={note.id}
              accessibilityRole="button"
              accessibilityLabel={`${note.count} new resources${
                note.read ? '' : ', unread'
              }`}
              onPress={() => open(note)}
              style={[styles.card, !note.read && styles.unread]}
            >
              <AppText variant="cardTitle">
                {note.count} new {note.count === 1 ? 'resource' : 'resources'}
              </AppText>
              <AppText color="muted" numberOfLines={2}>
                {note.titles.join(' · ')}
              </AppText>
              <AppText color="forest" variant="caption">
                {note.read ? 'Read' : 'Unread'} · View resources
              </AppText>
            </TouchableOpacity>
          ))}
        </>
      ) : (
        <>
          {resources.map(resource => (
            <ResourceCard
              key={resource.id}
              resource={resource}
              token={token}
              onOpen={onOpen}
              onChange={updated =>
                setResources(rows =>
                  rows
                    .map(row => (row.id === updated.id ? updated : row))
                    .filter(
                      row => !['hidden', 'irrelevant'].includes(row.preference),
                    ),
                )
              }
            />
          ))}
          {next !== null && !loading && (
            <AppButton
              label="More resources"
              outline
              onPress={() => setOffset(next)}
            />
          )}
        </>
      )}
      {loading && <ActivityIndicator color={colors.forest} />}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  card: {
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    gap: 12,
    marginBottom: 12,
  },
  unread: { borderColor: colors.forest, backgroundColor: colors.pale },
});
