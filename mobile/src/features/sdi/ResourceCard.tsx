import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { colors } from '../../theme';
import { PersonalizedResource, updateFeedback } from './data';
import { ResourceCover } from './ResourceCover';
const methods: Record<string, string> = {
  subject_exact: 'Matching subject heading',
  subject_phrase: 'Phrase in a subject heading',
  title_phrase: 'Phrase in the title',
  abstract_phrase: 'Phrase in the description',
  topic_parent: 'Related research area',
  subject_parent: 'Related subject',
};
export function ResourceCard({
  resource,
  token,
  onOpen,
  onChange,
  featured = false,
}: {
  resource: PersonalizedResource;
  token: string;
  onOpen: (resource: PersonalizedResource) => void;
  onChange: (resource: PersonalizedResource) => void;
  featured?: boolean;
}) {
  const safe = useSafeAreaInsets();
  const [sheet, setSheet] = useState<'feedback' | 'why' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change(value: {
    saved?: boolean;
    preference?: PersonalizedResource['preference'];
  }) {
    setBusy(true);
    setError('');
    try {
      const updated = await updateFeedback(token, resource, value);
      onChange({
        ...resource,
        ...updated,
        reason: resource.reason,
        fallback: resource.fallback,
        ...(resource.match ? { match: resource.match } : {}),
        ...(resource.cover_url ? { cover_url: resource.cover_url } : {}),
      });
      setSheet(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update.');
    } finally {
      setBusy(false);
    }
  }
  const type =
    resource.kind === 'ebook'
      ? 'E-BOOK'
      : resource.kind === 'koha'
      ? 'CATALOGUE'
      : 'LIBRARY BOOK';
  const topic =
    resource.match?.term_label ||
    resource.reason.replace(/^Because you follow |^More in /, '');
  const savedReason = resource.reason === 'Saved by you';
  return (
    <View style={[styles.card, featured && styles.featured]}>
      {featured && (
        <View style={styles.featureHeader}>
          <View style={styles.marker} />
          <AppText variant="tiny" color="moss" style={styles.tracking}>
            A PLACE TO START
          </AppText>
        </View>
      )}
      <View style={styles.main}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Open ${resource.title}`}
          onPress={() => onOpen(resource)}
          style={styles.coverTap}
        >
          <ResourceCover resource={resource} large={featured} />
        </TouchableOpacity>
        <View style={styles.copy}>
          <View style={styles.topRow}>
            <AppText variant="tiny" color="muted" style={styles.tracking}>
              {type}
            </AppText>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Feedback for ${resource.title}`}
              disabled={busy}
              onPress={() => setSheet('feedback')}
              style={styles.more}
              hitSlop={4}
            >
              <AppText color="muted" style={styles.dots}>
                •••
              </AppText>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`View ${resource.title}`}
            onPress={() => onOpen(resource)}
          >
            <AppText
              variant="cardTitle"
              numberOfLines={featured ? 4 : 3}
              style={featured ? styles.featureTitle : styles.title}
            >
              {resource.title}
            </AppText>
            {!!resource.author && (
              <AppText
                color="muted"
                variant="caption"
                numberOfLines={featured ? 2 : 1}
                style={styles.author}
              >
                {resource.author}
              </AppText>
            )}
          </TouchableOpacity>
          <View style={styles.actions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                resource.saved
                  ? `Unsave ${resource.title}`
                  : `Save ${resource.title}`
              }
              disabled={busy}
              onPress={() => change({ saved: !resource.saved })}
              style={[styles.save, resource.saved && styles.saved]}
            >
              <Icon
                name={resource.saved ? 'check' : 'book'}
                size={15}
                color={colors.forest}
              />
              <AppText color="forest" variant="caption">
                {resource.saved ? 'Saved' : 'Save'}
              </AppText>
            </TouchableOpacity>
            {featured && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Read details for ${resource.title}`}
                onPress={() => onOpen(resource)}
                style={styles.open}
              >
                <AppText color="forest" variant="caption">
                  Details
                </AppText>
                <Icon name="arrowRight" size={16} color={colors.forest} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
      {!!topic && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Why this resource? ${resource.reason}`}
          onPress={() => setSheet('why')}
          style={[styles.reasonRow, featured && styles.featureReason]}
        >
          <View
            style={[styles.reasonDot, resource.fallback && styles.broadDot]}
          />
          <AppText
            color="muted"
            variant="caption"
            numberOfLines={1}
            style={styles.reasonText}
          >
            {resource.fallback
              ? `Broader subject · ${topic}`
              : savedReason
              ? 'In your reading list'
              : topic}
          </AppText>
          <AppText color="forest" variant="caption">
            Why this?
          </AppText>
        </TouchableOpacity>
      )}
      {!!error && (
        <AppText color="danger" accessibilityRole="alert" style={styles.error}>
          {error}
        </AppText>
      )}
      <Modal
        visible={!!sheet}
        transparent
        animationType="slide"
        onRequestClose={() => !busy && setSheet(null)}
      >
        <View style={styles.scrim}>
          <View
            style={[styles.sheet, { paddingBottom: Math.max(safe.bottom, 24) }]}
          >
            <View style={styles.grabber} />
            <View style={styles.sheetHeader}>
              <AppText variant="section" style={styles.sheetTitle}>
                {sheet === 'why' ? 'Why this resource?' : 'Make it more yours'}
              </AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close feedback"
                disabled={busy}
                onPress={() => setSheet(null)}
                style={styles.touch}
              >
                <Icon name="close" size={20} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.sheetContent}>
              <AppText color="muted" numberOfLines={2}>
                {resource.title}
              </AppText>
              {sheet === 'why' ? (
                <>
                  <View style={styles.whyBlock}>
                    <AppText variant="bodyMedium">
                      {resource.fallback
                        ? 'A broader subject suggestion'
                        : savedReason
                        ? 'Saved by you'
                        : resource.match
                        ? 'Connected to your interests'
                        : 'From your library'}
                    </AppText>
                    <AppText color="muted">{resource.reason}</AppText>
                  </View>
                  {resource.match && (
                    <View style={styles.evidence}>
                      <AppText
                        variant="tiny"
                        color="moss"
                        style={styles.tracking}
                      >
                        {methods[resource.match.method] ||
                          'CATALOGUE CONNECTION'}
                      </AppText>
                      <AppText color="ink" style={styles.quote}>
                        {resource.match.evidence}
                      </AppText>
                    </View>
                  )}
                  <AppText color="muted" variant="caption">
                    {savedReason
                      ? 'You can remove this from your reading list at any time.'
                      : resource.fallback
                      ? 'This comes from a broader subject you selected. Use feedback if you want fewer suggestions like this.'
                      : 'We use catalogue subjects, titles and descriptions to connect resources to your selected interests. Save and More like this can influence their order.'}
                  </AppText>
                </>
              ) : (
                <>
                  {(
                    [
                      [
                        'more',
                        'More like this',
                        'Find more in this area',
                        'book',
                      ],
                      [
                        'irrelevant',
                        'Not relevant',
                        'Improve future suggestions',
                        'close',
                      ],
                      [
                        'hidden',
                        'Hide this resource',
                        'Remove it from recommendations',
                        'eye',
                      ],
                      [
                        'neutral',
                        'Reset feedback',
                        'Undo your earlier preference',
                        'activity',
                      ],
                    ] as const
                  ).map(([value, title, subtitle, icon]) => (
                    <TouchableOpacity
                      accessibilityRole="button"
                      key={value}
                      disabled={busy}
                      onPress={() => change({ preference: value })}
                      style={styles.action}
                    >
                      <View style={styles.actionIcon}>
                        <Icon
                          name={icon}
                          size={19}
                          color={
                            value === 'hidden' ? colors.danger : colors.forest
                          }
                        />
                      </View>
                      <View style={styles.copy}>
                        <AppText
                          variant="bodyMedium"
                          color={value === 'hidden' ? 'danger' : 'ink'}
                        >
                          {title}
                        </AppText>
                        <AppText variant="caption" color="muted">
                          {subtitle}
                        </AppText>
                      </View>
                      <Icon name="chevron" size={16} color={colors.faint} />
                    </TouchableOpacity>
                  ))}
                  <AppText color="muted" variant="caption">
                    Your chosen subjects and interests stay under your control.
                  </AppText>
                </>
              )}
              {!!error && (
                <AppText color="danger" accessibilityRole="alert">
                  {error}
                </AppText>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
    overflow: 'hidden',
  },
  featured: {
    backgroundColor: '#EFF3FC',
    borderColor: '#DFE7F6',
    borderRadius: 24,
  },
  featureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 19,
    paddingBottom: 4,
  },
  marker: {
    width: 5,
    height: 14,
    borderRadius: 3,
    backgroundColor: colors.forest,
  },
  tracking: { letterSpacing: 1.2 },
  main: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
  },
  coverTap: { alignSelf: 'flex-start', paddingTop: 3 },
  copy: { flex: 1, minWidth: 0 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 22,
    marginTop: -8,
  },
  more: {
    minWidth: 44,
    minHeight: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  dots: { letterSpacing: 2, fontSize: 14 },
  title: { fontSize: 16, lineHeight: 22 },
  featureTitle: { fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  author: { marginTop: 7 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 4,
  },
  save: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 8,
    marginLeft: -8,
    borderRadius: 9,
  },
  saved: { backgroundColor: colors.pale },
  open: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    paddingLeft: 6,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    minHeight: 46,
    borderTopWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FBFCFF',
  },
  featureReason: { backgroundColor: '#E8EEFA', borderColor: '#DFE7F6' },
  reasonDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.forest,
  },
  broadDot: { backgroundColor: colors.muted },
  reasonText: { flex: 1 },
  error: { padding: 16 },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shade },
  sheet: {
    backgroundColor: colors.surface,
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 3,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sheetTitle: { fontSize: 23, lineHeight: 29, flex: 1 },
  touch: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: { gap: 16, paddingBottom: 12, paddingTop: 6 },
  action: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whyBlock: {
    gap: 7,
    padding: 16,
    backgroundColor: colors.pale,
    borderRadius: 16,
  },
  evidence: {
    gap: 10,
    borderLeftWidth: 3,
    borderColor: colors.paleStrong,
    paddingLeft: 14,
  },
  quote: { fontSize: 14, lineHeight: 22 },
});
