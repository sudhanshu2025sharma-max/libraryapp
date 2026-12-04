import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { Icon } from './Icon';
import { AppText } from './AppText';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <View style={styles.row}>
      <View style={[styles.mark, light && styles.lightMark]}>
        <Icon name="book" size={23} color={colors.surface} />
      </View>
      <View>
        <AppText
          variant="bodyMedium"
          color={light ? 'surface' : 'ink'}
          style={styles.name}
        >
          IIT DELHI
        </AppText>
        <AppText variant="tiny" color={light ? 'surface' : 'muted'}>
          Central Library
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mark: {
    height: 38,
    width: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.forest,
  },
  lightMark: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.surface,
  },
  name: { fontWeight: '900', letterSpacing: 2.5 },
});
