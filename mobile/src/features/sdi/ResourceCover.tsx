import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { API_BASE } from '../../api';
import { AppText } from '../../components/AppText';
import { PersonalizedResource } from './data';
const palettes = [
  ['#20384D', '#E1D9C7'],
  ['#B65F4A', '#FFF2DF'],
  ['#526A59', '#EDF1E5'],
  ['#C49B52', '#242D40'],
  ['#465E92', '#EFF2FC'],
  ['#755E77', '#FAF0F0'],
];
export function ResourceCover({
  resource,
  large = false,
}: {
  resource: PersonalizedResource;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [resource.cover_url]);
  const hash = Array.from(resource.title).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const [paper, ink] = palettes[hash % palettes.length];
  const url = resource.cover_url?.startsWith('/api/')
    ? API_BASE.replace(/\/api\/?$/, '') + resource.cover_url
    : null;
  return (
    <View
      accessible={false}
      style={[styles.shadow, large ? styles.large : styles.regular]}
    >
      <View style={[styles.book, { backgroundColor: paper }]}>
        <View style={styles.print}>
          <View style={[styles.rule, { backgroundColor: ink }]} />
          <AppText
            numberOfLines={large ? 5 : 4}
            style={[
              styles.coverTitle,
              { color: ink },
              large && styles.largeTitle,
            ]}
          >
            {resource.title}
          </AppText>
          <View style={styles.fill} />
          <AppText
            numberOfLines={2}
            style={[styles.coverAuthor, { color: ink }]}
          >
            {resource.author || 'LIBRARY COLLECTION'}
          </AppText>
        </View>
        {url && !failed && (
          <Image
            source={{ uri: url }}
            onError={() => setFailed(true)}
            resizeMode="contain"
            style={styles.image}
          />
        )}
        <View style={styles.spine} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  regular: { width: 74, height: 108 },
  large: { width: 108, height: 158 },
  shadow: {
    borderRadius: 5,
    shadowColor: '#152440',
    shadowOffset: { width: 3, height: 7 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 3,
  },
  book: { flex: 1, borderRadius: 5, overflow: 'hidden' },
  image: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  print: { padding: 10, paddingLeft: 12, flex: 1 },
  rule: { width: 16, height: 2, marginBottom: 10, opacity: 0.7 },
  coverTitle: {
    fontFamily: 'serif',
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
  },
  largeTitle: { fontSize: 14, lineHeight: 18 },
  coverAuthor: { fontSize: 6, lineHeight: 9, letterSpacing: 0.4 },
  spine: {
    position: 'absolute',
    left: 3,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  fill: { flex: 1 },
});
