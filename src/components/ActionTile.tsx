import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { Icon, IconName } from './Icon';
import { AppText } from './AppText';

export function ActionTile({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: IconName;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.82}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.icon}>
        <Icon name={icon} color={colors.forest} />
      </View>
      <AppText variant="bodyMedium" numberOfLines={1} style={styles.title}>
        {title}
      </AppText>
      <AppText variant="caption" color="muted" numberOfLines={1}>
        {detail}
      </AppText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48%',
    height: 136,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.pale,
  },
  title: { marginTop: spacing.md },
  arrow: { position: 'absolute', right: spacing.lg, top: spacing.lg },
});
