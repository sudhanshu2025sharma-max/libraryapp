import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import { AppText } from '../components/AppText';
import { EmptyState } from '../components/EmptyState';
import { colors, radius, spacing } from '../theme';

type Props = { url: string; title: string; onClose: () => void };

export function ResourceWebScreen({ url, title, onClose }: Props) {
  const safe = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const [currentUrl, setCurrentUrl] = useState(url);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (canGoBack) web.current?.goBack();
        else onClose();
        return true;
      },
    );
    return () => subscription.remove();
  }, [canGoBack, onClose]);
  const host =
    /^https?:\/\/([^/:?#]+)/i.exec(currentUrl)?.[1] || 'Online resource';
  return (
    <View style={[styles.fill, { paddingTop: safe.top }]}>
      <StatusBar backgroundColor={colors.cream} barStyle="dark-content" />
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close browser"
          onPress={onClose}
          style={styles.close}
        >
          <AppText variant="section">×</AppText>
        </TouchableOpacity>
        <View style={styles.heading}>
          <AppText variant="bodyMedium" numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="caption" color="muted" numberOfLines={1}>
            {host}
          </AppText>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh page"
          onPress={() => {
            setError(false);
            setReload(value => value + 1);
          }}
          style={styles.refresh}
        >
          <AppText variant="section" color="forest">
            ↻
          </AppText>
        </TouchableOpacity>
      </View>
      {loading && (
        <View style={styles.progress}>
          <ActivityIndicator color={colors.forest} />
          <AppText variant="caption" color="muted">
            Connecting to the resource…
          </AppText>
        </View>
      )}
      {error ? (
        <View style={styles.error}>
          <EmptyState
            icon="!"
            title="Page could not load"
            message="Check your connection or institutional access, then try again."
            actionLabel="Retry"
            onAction={() => {
              setError(false);
              setReload(value => value + 1);
            }}
          />
        </View>
      ) : (
        <WebView
          key={reload}
          ref={web}
          source={{ uri: currentUrl }}
          originWhitelist={['*']}
          setSupportMultipleWindows={false}
          onOpenWindow={event => {
            const target = event.nativeEvent.targetUrl;
            if (/^https?:\/\//i.test(target)) setCurrentUrl(target);
          }}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          onNavigationStateChange={state => setCanGoBack(state.canGoBack)}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setError(true);
          }}
          onShouldStartLoadWithRequest={request =>
            /^https?:\/\//i.test(request.url) || request.url === 'about:blank'
          }
          style={styles.web}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cream },
  header: {
    height: 64,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  close: {
    height: 42,
    width: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { flex: 1 },
  refresh: {
    height: 42,
    width: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: {
    position: 'absolute',
    top: 80,
    alignSelf: 'center',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    elevation: 4,
  },
  web: { flex: 1, backgroundColor: colors.surface },
  error: { flex: 1, justifyContent: 'center', padding: spacing.xl },
});
