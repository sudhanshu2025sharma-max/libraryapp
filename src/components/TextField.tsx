import React from 'react';
import { KeyboardTypeOptions, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme';
import { AppText } from './AppText';

type Props = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secure?: boolean;
  email?: boolean;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  secure = false,
  email = false,
  multiline = false,
  keyboardType,
}: Props) {
  return (
    <View style={styles.group}>
      <AppText variant="bodyMedium" style={styles.label}>
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={keyboardType || (email ? 'email-address' : 'default')}
        multiline={multiline}
        secureTextEntry={secure}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  multiline: { height: 108, paddingVertical: 14, textAlignVertical: 'top' },
  group: { marginBottom: spacing.lg },
  label: { marginBottom: spacing.sm },
  input: {
    height: 55,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    fontSize: typography.body.fontSize,
    color: colors.ink,
  },
});
