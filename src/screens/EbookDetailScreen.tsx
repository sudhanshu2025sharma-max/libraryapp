import React, {useEffect, useState} from 'react';
import {ScrollView, StatusBar, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AppButton} from '../components/AppButton';
import {useDialog} from '../components/AppDialog';
import {AppText} from '../components/AppText';
import {BookCover} from '../components/BookCover';
import {DetailRow} from '../components/DetailRow';
import {EmptyState} from '../components/EmptyState';
import {LoadingSkeleton} from '../components/LoadingSkeleton';
import {ScreenHeader} from '../components/ScreenHeader';
import {Ebook, EbookDetail, getEbookDetail} from '../data/ebooks';
import {colors, radius, spacing} from '../theme';

type Props = {book: Ebook; onBack: () => void; onOpen: (url: string, title: string) => void};

export function EbookDetailScreen({book, onBack, onOpen}: Props) {
  const safe = useSafeAreaInsets();
  const {showDialog} = useDialog();
  const [detail, setDetail] = useState<EbookDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {let live = true; setLoading(true); getEbookDetail(book.id).then(value => {if (live) setDetail(value);}).catch(cause => {if (live) setError(cause instanceof Error ? cause.message : 'Please try again.');}).finally(() => {if (live) setLoading(false);}); return () => {live = false;};}, [book.id]);
  function open() {
    if (!detail?.url || !/^https?:\/\/[^\s/]+/i.test(detail.url)) {showDialog({title: 'Link unavailable', message: 'This e-book does not have a usable access link.'}); return;}
    onOpen(detail.url, detail.title);
  }
  const item = detail || book;
  return <ScrollView style={styles.fill} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, {paddingTop: safe.top + spacing.lg}]}><StatusBar backgroundColor={colors.cream} barStyle="dark-content" /><ScreenHeader title="E-book details" subtitle="Digital collection" onBack={onBack} /><View style={styles.hero}><View style={styles.heroGlow} /><BookCover id={item.id} title={item.title} category={item.subject} uri={item.cover_url} sourceType="ebook" large /><View style={styles.tag}><AppText variant="tiny" color="surface">AVAILABLE ONLINE</AppText></View></View><AppText variant="tiny" color="moss" style={styles.eyebrow}>YOUR DIGITAL LIBRARY</AppText><AppText variant="title" style={styles.title}>{item.title}</AppText><AppText color="muted" style={styles.author}>{item.author || 'Author not listed'}</AppText>{loading ? <LoadingSkeleton rows={1} /> : error ? <EmptyState title="Details unavailable" message={error} /> : detail && <><AppButton label="Read online" onPress={open} style={styles.readButton} /><AppText variant="caption" color="muted" style={styles.accessNote}>Opens inside the app. Some providers may ask for institutional access.</AppText><View style={styles.details}><AppText variant="section" style={styles.detailsTitle}>About this e-book</AppText><DetailRow label="Subject" value={detail.subject} /><DetailRow label="Publisher" value={detail.publisher} /><DetailRow label="Published" value={detail.year} /><DetailRow label="Edition" value={detail.volume_edition} /><DetailRow label="ISBN" value={detail.isbn} /></View></>}</ScrollView>;
}

const styles = StyleSheet.create({
  fill: {flex: 1, backgroundColor: colors.cream}, content: {paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl},
  hero: {height: 290, borderRadius: radius.xl, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', overflow: 'hidden'}, heroGlow: {position: 'absolute', width: 250, height: 250, borderRadius: 125, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)'},
  tag: {position: 'absolute', bottom: spacing.lg, backgroundColor: colors.glass, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg},
  eyebrow: {letterSpacing: 1.6, marginTop: spacing.xl}, title: {marginTop: spacing.sm}, author: {marginTop: spacing.sm},
  readButton: {marginTop: spacing.xl}, accessNote: {textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl},
  details: {backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, borderWidth: 1, borderColor: colors.line}, detailsTitle: {marginBottom: spacing.sm},
});
