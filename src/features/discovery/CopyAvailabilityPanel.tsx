import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { colors, radius, spacing } from '../../theme';
import { CopyAvailability } from './data';

export function CopyAvailabilityPanel({
  value,
  checking = false,
  compact = false,
}: {
  value?: CopyAvailability;
  checking?: boolean;
  compact?: boolean;
}) {
  const [shown, setShown] = useState(20);
  const label = value?.stale
    ? `Last reported: ${value.label.replace(/^Last reported: /, '')}`
    : value?.label || 'Availability not confirmed';
  return (
    <View style={styles.panel}>
      <AppText variant="tiny" color="moss">
        LIBRARY COPY AVAILABILITY
      </AppText>
      <AppText
        variant="bodyMedium"
        color={
          value?.status === 'available' && !value.stale ? 'forest' : 'muted'
        }
      >
        {checking && !value?.checked_at ? 'Checking Koha copy status…' : label}
      </AppText>
      {value?.total_copies !== undefined && (
        <AppText variant="caption" color="muted">
          {value.available_copies || 0} available · {value.total_copies}{' '}
          {value.truncated ? 'copies checked' : 'copies'}
        </AppText>
      )}
      {value?.items.slice(0, compact ? 2 : shown).map((copy, index) => (
        <View key={index} style={styles.copy}>
          <AppText variant="caption" color="muted">
            {copy.label}
            {copy.location ? ` · ${copy.location}` : ''}
          </AppText>
          {copy.call_number ? (
            <AppText variant="caption">Call number: {copy.call_number}</AppText>
          ) : null}
          {!compact && copy.barcode ? (
            <AppText variant="caption" color="muted">
              Accession: {copy.barcode}
            </AppText>
          ) : null}
          {copy.due_date ? (
            <AppText variant="caption" color="muted">
              Due: {copy.due_date}
            </AppText>
          ) : null}
        </View>
      ))}
      {compact && (value?.items.length || 0) > 2 && (
        <AppText variant="caption" color="muted">
          More copy details in book details
        </AppText>
      )}
      {!compact && (value?.items.length || 0) > shown && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setShown(count => count + 20)}
          style={styles.more}
        >
          <AppText variant="bodyMedium" color="forest">
            Show more copies
          </AppText>
        </TouchableOpacity>
      )}
      {value?.checked_at && (
        <AppText variant="caption" color="muted">
          Checked {new Date(value.checked_at).toLocaleString('en-IN')}
          {value.stale ? ' · Could not refresh; check with the library' : ''}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.pale,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.xs,
    marginVertical: spacing.md,
  },
  copy: { marginTop: spacing.sm },
  more: { minHeight: 44, justifyContent: 'center' },
});
