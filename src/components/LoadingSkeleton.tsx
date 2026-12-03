import React, {useEffect, useRef} from 'react';
import {Animated, StyleSheet, View} from 'react-native';
import {colors, radius, spacing} from '../theme';

export function LoadingSkeleton({rows = 3}: {rows?: number}) {
  const opacity = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(opacity, {toValue: 1, duration: 750, useNativeDriver: true}),
      Animated.timing(opacity, {toValue: 0.45, duration: 750, useNativeDriver: true}),
    ]));
    animation.start();
    return () => animation.stop();
  }, [opacity]);
  return <Animated.View style={{opacity}}>{Array.from({length: rows}, (_, index) => <View key={index} style={styles.card}><View style={styles.cover} /><View style={styles.text}><View style={styles.short} /><View style={styles.long} /><View style={styles.medium} /><View style={styles.short} /></View></View>)}</Animated.View>;
}

const bar = {backgroundColor: colors.pale, borderRadius: radius.sm};
const styles = StyleSheet.create({
  card: {height: 134, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, flexDirection: 'row', gap: spacing.md},
  cover: {...bar, width: 76, height: 108},
  text: {flex: 1, justifyContent: 'space-around', paddingVertical: spacing.sm},
  short: {...bar, width: '35%', height: 10},
  medium: {...bar, width: '55%', height: 11},
  long: {...bar, width: '88%', height: 15},
});
