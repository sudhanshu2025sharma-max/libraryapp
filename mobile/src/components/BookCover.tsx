import React, {useEffect, useRef, useState} from 'react';
import {Animated, StyleSheet, View} from 'react-native';
import {API_BASE} from '../api';
import {colors, radius, spacing} from '../theme';
import {AppText} from './AppText';

const coverColors = ['#315F57', '#896449', '#4D5879', '#9B705A', '#527E73'];

type Props = {id: number; title: string; category?: string; uri?: string | null; large?: boolean; featured?: boolean; sourceType?: 'arrival' | 'ebook'};

export function BookCover({id, title, category, uri, large = false, featured = false, sourceType = 'arrival'}: Props) {
  const [failed, setFailed] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {setFailed(false); opacity.setValue(0);}, [id, uri, opacity]);
  const imageUri = uri ? `${API_BASE}/${sourceType === 'ebook' ? 'ebooks' : 'new-arrivals'}/${id}/cover/` : null;
  return <View style={[styles.cover, large ? styles.large : featured ? styles.featured : styles.small, {backgroundColor: coverColors[id % coverColors.length]}]}>
    <View style={styles.line} /><View style={styles.decor}><AppText variant={large ? 'section' : 'bodyMedium'} color="surface" numberOfLines={large ? 5 : 4}>{title}</AppText></View><AppText variant="tiny" color="surface" numberOfLines={2} style={styles.category}>{category?.split(';')[0] || 'LIBRARY'}</AppText>
    {imageUri && !failed && <Animated.Image source={{uri: imageUri}} style={[StyleSheet.absoluteFill, {opacity}]} resizeMode="cover" onLoad={() => Animated.timing(opacity, {toValue: 1, duration: 280, useNativeDriver: true}).start()} onError={() => setFailed(true)} />}
  </View>;
}

const styles = StyleSheet.create({
  cover: {overflow: 'hidden', borderRadius: radius.sm, padding: spacing.sm, justifyContent: 'space-between'},
  small: {width: 76, height: 108},
  featured: {width: 110, height: 160, padding: spacing.md},
  large: {width: 175, height: 245, padding: spacing.lg, borderRadius: radius.md},
  line: {width: '45%', height: 3, borderRadius: 3, backgroundColor: colors.gold},
  decor: {flex: 1, justifyContent: 'center'},
  category: {opacity: 0.84, letterSpacing: 0.7},
});
