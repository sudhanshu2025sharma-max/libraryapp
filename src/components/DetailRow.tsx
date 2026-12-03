import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors, spacing} from '../theme';
import {AppText} from './AppText';

export function DetailRow({label, value}: {label: string; value?: string | number | null}) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  return <View style={styles.row}><AppText variant="caption" color="muted" style={styles.label}>{label}</AppText><AppText variant="bodyMedium" style={styles.value}>{String(value)}</AppText></View>;
}

const styles = StyleSheet.create({
  row: {paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: 'row', gap: spacing.md},
  label: {width: 100}, value: {flex: 1},
});
