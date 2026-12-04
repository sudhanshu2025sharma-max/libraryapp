import React, {createContext, useCallback, useContext, useMemo, useState} from 'react';
import {Modal, Pressable, StyleSheet, View} from 'react-native';
import {colors, radius, spacing} from '../theme';
import {AppButton} from './AppButton';
import {AppText} from './AppText';

type Dialog = {title: string; message: string; actionLabel?: string; onAction?: () => void};
type DialogContextValue = {showDialog: (dialog: Dialog) => void; closeDialog: () => void};
const DialogContext = createContext<DialogContextValue | null>(null);

export function DialogProvider({children}: {children: React.ReactNode}) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  const showDialog = useCallback((value: Dialog) => setDialog(value), []);
  const value = useMemo(() => ({showDialog, closeDialog}), [showDialog, closeDialog]);
  return <DialogContext.Provider value={value}>{children}<Modal visible={!!dialog} transparent animationType="fade" onRequestClose={closeDialog}><View style={styles.backdrop}><Pressable style={StyleSheet.absoluteFill} onPress={closeDialog} /><View style={styles.card}><View style={styles.icon}><AppText variant="section" color="forest">✳</AppText></View><AppText variant="section" style={styles.title}>{dialog?.title}</AppText><AppText color="muted" style={styles.message}>{dialog?.message}</AppText><AppButton label={dialog?.actionLabel || 'Got it'} onPress={() => {closeDialog(); dialog?.onAction?.();}} /></View></View></Modal></DialogContext.Provider>;
}

export function useDialog() {
  const context = useContext(DialogContext);
  if (!context) throw new Error('DialogProvider is missing');
  return context;
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: colors.shadeStrong, justifyContent: 'center', padding: spacing.xl},
  card: {backgroundColor: colors.cream, borderRadius: radius.xl, padding: spacing.xl},
  icon: {height: 48, width: 48, borderRadius: radius.md, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg},
  title: {marginBottom: spacing.sm},
  message: {marginBottom: spacing.xl},
});
