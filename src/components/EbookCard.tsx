import React, {useEffect, useRef} from 'react';
import {Animated, StyleSheet, TouchableOpacity, View} from 'react-native';
import {Ebook} from '../data/ebooks';
import {colors, radius, spacing} from '../theme';
import {AppText} from './AppText';
import {BookCover} from './BookCover';

export function EbookCard({book, index, onPress}: {book: Ebook; index: number; onPress: () => void}) {
  const progress = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, {toValue: 1, duration: 410, delay: Math.min(index, 7) * 45, useNativeDriver: true});
    animation.start();
    return () => animation.stop();
  }, [index, progress]);
  const press = (toValue: number) => Animated.spring(scale, {toValue, speed: 28, bounciness: 4, useNativeDriver: true}).start();
  return <Animated.View style={{opacity: progress, transform: [{translateY: progress.interpolate({inputRange: [0, 1], outputRange: [16, 0]})}, {scale}]}}><TouchableOpacity accessibilityRole="button" activeOpacity={0.95} onPress={onPress} onPressIn={() => press(0.98)} onPressOut={() => press(1)} style={styles.card}><BookCover id={book.id} title={book.title} category={book.subject} uri={book.cover_url} sourceType="ebook" /><View style={styles.content}><View style={styles.top}><AppText variant="tiny" color="moss" style={styles.kicker}>E-BOOK</AppText><AppText variant="caption" color="moss">{book.year || 'DIGITAL'}</AppText></View><AppText variant="cardTitle" numberOfLines={2} style={styles.title}>{book.title}</AppText><AppText color="muted" numberOfLines={1}>{book.author || 'Author not listed'}</AppText><View style={styles.bottom}><View style={styles.subject}><AppText variant="caption" color="forest" numberOfLines={1}>{book.subject?.split(',')[0] || 'General collection'}</AppText></View><AppText variant="bodyMedium" color="forest">↗</AppText></View></View></TouchableOpacity></Animated.View>;
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.md, flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md, elevation: 1},
  content: {flex: 1, justifyContent: 'space-between', paddingVertical: spacing.xs},
  top: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  kicker: {letterSpacing: 1.7}, title: {marginTop: spacing.xs},
  bottom: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xs},
  subject: {flex: 1, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, backgroundColor: colors.pale, borderRadius: radius.sm, marginRight: spacing.sm},
});
