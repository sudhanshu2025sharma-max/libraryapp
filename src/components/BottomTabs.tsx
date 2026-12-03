import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { colors, spacing } from '../theme';
import { Icon, IconName } from './Icon';
import { AppText } from './AppText';

export type Tab = 'Home' | 'Explore' | 'Activity' | 'Profile';
const icons: Record<Tab, IconName> = {
  Home: 'home',
  Explore: 'search',
  Activity: 'activity',
  Profile: 'user',
};

export function BottomTabs({
  selected,
  onSelect,
  bottomInset,
}: {
  selected: Tab;
  onSelect: (tab: Tab) => void;
  bottomInset: number;
}) {
  return (
    <View
      style={[styles.bar, { paddingBottom: Math.max(bottomInset, spacing.sm) }]}
    >
      {(Object.keys(icons) as Tab[]).map(tab => (
        <TouchableOpacity
          key={tab}
          accessibilityRole="tab"
          accessibilityState={{ selected: selected === tab }}
          onPress={() => onSelect(tab)}
          style={styles.item}
        >
          <View
            style={[
              styles.active,
              selected === tab && { backgroundColor: colors.pale },
            ]}
          >
            <Icon
              name={icons[tab]}
              color={selected === tab ? colors.forest : colors.muted}
            />
          </View>
          <AppText variant="tiny" color={selected === tab ? 'forest' : 'faint'}>
            {tab}
          </AppText>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: colors.surface,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  active: { paddingHorizontal: 18, paddingVertical: 5, borderRadius: 16 },
  item: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: spacing.xs },
});
