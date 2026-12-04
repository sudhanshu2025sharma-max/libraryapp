import React from 'react';
import {ScrollView, StatusBar, StyleSheet} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {LibraryUser} from '../api';
import {AppText} from '../components/AppText';
import {EmptyState} from '../components/EmptyState';
import {colors, spacing} from '../theme';

export function ActivityScreen({user, onSignIn}: {user: LibraryUser | null; onSignIn: () => void}) {
  const safe = useSafeAreaInsets();
  return <ScrollView style={styles.fill} contentContainerStyle={[styles.content, {paddingTop: safe.top + spacing.xl}]}><StatusBar backgroundColor={colors.cream} barStyle="dark-content" /><AppText variant="tiny" color="moss" style={styles.eyebrow}>YOUR ACCOUNT</AppText><AppText variant="title">My activity</AppText><EmptyState icon="▤" title="Library activity" message={user ? 'Loan and reservation history is not available in this view yet.' : 'Sign in to keep your library activity in one place.'} actionLabel={user ? undefined : 'Sign in'} onAction={user ? undefined : onSignIn} /></ScrollView>;
}

const styles = StyleSheet.create({fill: {flex: 1, backgroundColor: colors.cream}, content: {paddingHorizontal: spacing.xl, paddingBottom: 120}, eyebrow: {letterSpacing: 1.7, marginBottom: spacing.sm}});
