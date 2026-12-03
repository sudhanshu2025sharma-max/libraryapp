import React, {useRef} from 'react';
import {Animated, StyleSheet, TouchableOpacity, View} from 'react-native';
import {Arrival} from '../data/newArrivals';
import {colors, radius, spacing} from '../theme';
import {AppText} from './AppText';
import {BookCover} from './BookCover';

export function BookCard({book, onPress}: {book: Arrival; onPress: () => void}) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (toValue: number) => Animated.spring(scale, {toValue, speed: 28, bounciness: 5, useNativeDriver: true}).start();
  return <Animated.View style={{transform: [{scale}]}}><TouchableOpacity accessibilityRole="button" activeOpacity={0.92} style={styles.card} onPress={onPress} onPressIn={() => press(0.975)} onPressOut={() => press(1)}>
    <BookCover id={book.id} title={book.title} category={book.category} uri={book.cover_url} />
    <View style={styles.content}><View style={styles.labelRow}><View style={styles.badge}><AppText variant="tiny" color="forest">JUST ADDED</AppText></View><AppText variant="caption" color="moss">{book.publication_year || 'NEW'}</AppText></View><AppText variant="cardTitle" numberOfLines={2} style={styles.title}>{book.title}</AppText><AppText variant="body" color="muted" numberOfLines={1}>{book.author || 'Author unavailable'}</AppText><View style={styles.meta}><View style={styles.dot} /><AppText variant="caption" color="muted" numberOfLines={1} style={styles.publisher}>{book.publisher || book.category?.split(';')[0] || 'Library collection'}</AppText></View></View>
    <View style={styles.arrowCircle}><AppText variant="bodyMedium" color="forest">↗</AppText></View>
  </TouchableOpacity></Animated.View>;
}

const styles = StyleSheet.create({
  card: {flexDirection: 'row', gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.line, marginBottom: spacing.md, alignItems: 'center', elevation: 1},
  content: {flex: 1, alignSelf: 'stretch', justifyContent: 'center'},
  labelRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm},
  badge: {backgroundColor: colors.pale, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs},
  title: {marginBottom: spacing.xs},
  meta: {marginTop: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  dot: {height: 5, width: 5, borderRadius: 3, backgroundColor: colors.moss},
  publisher: {flex: 1},
  arrowCircle: {width: 26, height: 26, backgroundColor: colors.pale, borderRadius: 13, alignItems: 'center', justifyContent: 'center'},
});
