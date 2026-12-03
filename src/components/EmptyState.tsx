import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { AppButton } from './AppButton';
import { Icon } from './Icon';
import { AppText } from './AppText';

export function EmptyState({
  icon = '✳',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: string;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.icon}>
        <Icon
          name={
            icon === '!'
              ? 'alert'
              : icon === '▤'
              ? 'activity'
              : icon === '⌕'
              ? 'search'
              : 'book'
          }
          size={30}
          color={colors.forest}
        />
      </View>
      <AppText variant="cardTitle" style={styles.title}>
        {title}
      </AppText>
      <AppText color="muted" style={styles.message}>
        {message}
      </AppText>
      {actionLabel && onAction && (
        <AppButton
          label={actionLabel}
          onPress={onAction}
          style={styles.action}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  icon: {
    height: 68,
    width: 68,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pale,
    marginBottom: spacing.lg,
  },
  title: { textAlign: 'center' },
  message: { textAlign: 'center', marginTop: spacing.sm },
  action: { alignSelf: 'stretch', marginTop: spacing.xl },
});
