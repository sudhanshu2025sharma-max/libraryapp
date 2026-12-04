import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, AuthResult } from '../../../api';
import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { TextField } from '../../../components/TextField';
import { colors } from '../../../theme';

type Props = {
  mode: 'signin' | 'signup';
  onBack: () => void;
  onSwitch: () => void;
  onSuccess: (result: AuthResult) => void;
};

export function AuthScreen({ mode, onBack, onSwitch, onSuccess }: Props) {
  const safe = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);

  async function submit() {
    if (!identifier.trim() || !password) {
      setError('Enter your User ID or Email and password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<AuthResult>('/auth/login/', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setPassword('');
      onSuccess(result);
    } catch (e) {
      setPassword('');
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />

      {/* Subtle Ambient Background Accents */}
      <View pointerEvents="none" style={styles.ambientTopGlow} />
      <View pointerEvents="none" style={styles.ambientBottomGlow} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: safe.top + 14, paddingBottom: safe.bottom + 24 },
        ]}
      >
        {/* Top Bar: Back Button + Institutional Badge */}
        <View style={styles.topBar}>
          <TouchableOpacity
            accessibilityLabel="Back"
            accessibilityRole="button"
            onPress={onBack}
            activeOpacity={0.75}
            style={styles.back}
          >
            <Icon name="arrowLeft" color={colors.ink} />
          </TouchableOpacity>

          <View style={styles.ssoBadge}>
            <View
              style={[
                styles.ssoDot,
                {
                  backgroundColor:
                    mode === 'signup' ? colors.gold : colors.forest,
                },
              ]}
            />
            <AppText variant="tiny" color="ink">
              IIT DELHI · KERBEROS
            </AppText>
          </View>
        </View>

        {/* Animated Hero Header */}
        <AuthHeroHeader mode={mode} />

        {/* Mode Segmented Toggle (Sign In vs Membership) */}
        <View style={styles.modeSwitcher}>
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => {
              if (mode !== 'signin') {
                setError('');
                onSwitch();
              }
            }}
            style={[
              styles.modeTab,
              mode === 'signin' ? styles.modeTabActive : undefined,
            ]}
          >
            <Icon
              name="book"
              size={15}
              color={mode === 'signin' ? colors.forest : colors.muted}
            />
            <AppText
              variant="caption"
              color={mode === 'signin' ? 'ink' : 'muted'}
              style={styles.modeTabText}
            >
              Sign in
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => {
              if (mode !== 'signup') {
                setError('');
                onSwitch();
              }
            }}
            style={[
              styles.modeTab,
              mode === 'signup' ? styles.modeTabActive : undefined,
            ]}
          >
            <Icon
              name="card"
              size={15}
              color={mode === 'signup' ? colors.forest : colors.muted}
            />
            <AppText
              variant="caption"
              color={mode === 'signup' ? 'ink' : 'muted'}
              style={styles.modeTabText}
            >
              Membership
            </AppText>
          </TouchableOpacity>
        </View>

        {/* Elevated Credentials Form Card */}
        <View style={styles.formCard}>
          <View
            style={[
              styles.formCardTopBar,
              {
                backgroundColor:
                  mode === 'signup' ? colors.gold : colors.forest,
              },
            ]}
          />

          <TextField
            label="User ID or institutional email"
            value={identifier}
            onChangeText={text => {
              setIdentifier(text);
              if (error) {
                setError('');
              }
            }}
            placeholder="Your IIT Delhi User ID or Email"
          />

          <View style={styles.fieldSpacer} />

          <TextField
            label="Kerberos password"
            value={password}
            onChangeText={text => {
              setPassword(text);
              if (error) {
                setError('');
              }
            }}
            placeholder="Enter your password"
            secure={!visible}
          />

          {/* Password Visibility Pill */}
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: visible }}
            onPress={() => setVisible(!visible)}
            activeOpacity={0.7}
            style={styles.showPill}
          >
            <Icon
              name="eye"
              size={16}
              color={visible ? colors.forest : colors.muted}
            />
            <AppText
              variant="caption"
              color={visible ? 'forest' : 'muted'}
            >
              {visible ? 'Hide password' : 'Show password'}
            </AppText>
          </TouchableOpacity>

          {/* Structured Alert Box for Errors */}
          {!!error && (
            <View style={styles.errorBanner}>
              <View style={styles.errorAccentBar} />
              <AppText
                color="danger"
                variant="caption"
                accessibilityRole="alert"
                style={styles.errorText}
              >
                {error}
              </AppText>
            </View>
          )}

          <AppButton
            label={mode === 'signup' ? 'Verify and continue' : 'Sign in'}
            onPress={submit}
            busy={busy}
          />
        </View>

        {/* Institutional Security Trust Card */}
        {/*<View style={styles.securityCard}>
          <View style={styles.shieldIconBox}>
            <Icon name="shield" size={18} color={colors.forest} />
          </View>
          <View style={styles.flex}>
            <AppText variant="caption" color="ink" style={styles.securityTitle}>
              Institutional Single Sign-On
            </AppText>
            <AppText color="muted" variant="caption">
              Use your institutional password. No separate library password is
              needed.
            </AppText>
          </View>
        </View>*/}

        {/* Bottom Switch Action */}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => {
            setError('');
            onSwitch();
          }}
          activeOpacity={0.75}
          style={styles.switch}
        >
          <AppText variant="caption" color="muted">
            {mode === 'signup'
              ? 'Already have an active library account?'
              : 'Need to activate your library privileges?'}
          </AppText>
          <AppText
            variant="bodyMedium"
            color="forest"
            style={styles.switchActionText}
          >
            {mode === 'signup'
              ? 'Sign in to your account →'
              : 'Apply for membership →'}
          </AppText>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AuthHeroHeader({ mode }: { mode: 'signin' | 'signup' }) {
  const entrance = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const modeAnim = useRef(new Animated.Value(mode === 'signup' ? 1 : 0)).current;

  useEffect(() => {
    const smoothInOut = Easing.inOut(Easing.sin);

    Animated.timing(entrance, {
      toValue: 1,
      duration: 750,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2800,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2800,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [entrance, floatAnim]);

  useEffect(() => {
    Animated.timing(modeAnim, {
      toValue: mode === 'signup' ? 1 : 0,
      duration: 450,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [mode, modeAnim]);

  const floatY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [2, -6],
  });

  const badgeRotate = modeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-6deg', '6deg'],
  });

  const sideCardSlideX = modeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 8],
  });

  const introSlideY = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  });

  return (
    <Animated.View
      style={[
        styles.intro,
        {
          opacity: entrance,
          transform: [{ translateY: introSlideY }],
        },
      ]}
    >
      {/* Visual Emblem Stage */}
      <View style={styles.emblemStage}>
        <View style={styles.emblemArchBg} />

        {/* Secondary Floating Mini Pass Card */}
        <Animated.View
          style={[
            styles.miniPassCard,
            {
              transform: [
                { translateX: sideCardSlideX },
                { translateY: floatY },
                { rotate: '10deg' },
              ],
            },
          ]}
        >
          <View style={styles.miniPassChip} />
          <View style={styles.miniPassLines}>
            <View style={styles.miniLineWide} />
            <View style={styles.miniLineShort} />
          </View>
        </Animated.View>

        {/* Primary Floating Icon Tile */}
        <Animated.View
          style={[
            styles.mark,
            {
              transform: [
                { translateY: floatY },
                { rotate: badgeRotate },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.markRibbon,
              {
                backgroundColor:
                  mode === 'signup' ? colors.gold : colors.forest,
              },
            ]}
          />
          <View style={styles.markInnerHalo}>
            <Icon
              name={mode === 'signup' ? 'card' : 'book'}
              size={36}
              color="white"
            />
          </View>
        </Animated.View>
      </View>

      {/* Title & Subtitle */}
      <AppText variant="title" style={styles.titleText}>
        {mode === 'signup' ? 'Join Central Library' : 'Welcome back'}
      </AppText>
      <AppText color="muted" style={styles.description}>
        {mode === 'signup'
          ? 'Verify your IIT Delhi account to start your membership application.'
          : 'Sign in to your IIT Delhi library account.'}
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    paddingHorizontal: 24,
    flexGrow: 1,
  },

  // --- Ambient Soft Glows ---
  ambientTopGlow: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.pale,
    opacity: 0.7,
  },
  ambientBottomGlow: {
    position: 'absolute',
    bottom: 40,
    left: -90,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: '#FFF1EE',
    opacity: 0.6,
  },

  // --- Top Navigation Bar ---
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ssoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
  },
  ssoDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  // --- Animated Hero Intro ---
  intro: {
    marginTop: 18,
    marginBottom: 20,
  },
  emblemStage: {
    width: 128,
    height: 96,
    justifyContent: 'center',
    marginBottom: 16,
  },
  emblemArchBg: {
    position: 'absolute',
    left: 0,
    width: 104,
    height: 88,
    borderTopLeftRadius: 44,
    borderTopRightRadius: 44,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    backgroundColor: colors.pale,
    borderWidth: 1,
    borderColor: colors.line,
  },
  miniPassCard: {
    position: 'absolute',
    right: 4,
    top: 12,
    width: 66,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#FFDCD5',
    borderWidth: 1.5,
    borderColor: colors.surface,
    padding: 8,
    justifyContent: 'space-between',
    elevation: 3,
  },
  miniPassChip: {
    width: 14,
    height: 10,
    borderRadius: 3,
    backgroundColor: colors.gold,
  },
  miniPassLines: {
    gap: 4,
  },
  miniLineWide: {
    width: 34,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(20, 33, 61, 0.22)',
  },
  miniLineShort: {
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(20, 33, 61, 0.14)',
  },
  mark: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    overflow: 'hidden',
    elevation: 7,
  },
  markRibbon: {
    position: 'absolute',
    top: 0,
    right: 12,
    width: 10,
    height: 16,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  markInnerHalo: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    letterSpacing: -0.6,
  },
  description: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
  },

  // --- Mode Segmented Switcher ---
  modeSwitcher: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
  },
  modeTabActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    elevation: 2,
  },
  modeTabText: {
    fontWeight: '600',
  },

  // --- Elevated Form Card ---
  formCard: {
    padding: 20,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    elevation: 4,
  },
  formCardTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  fieldSpacer: {
    height: 6,
  },
  showPill: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    alignSelf: 'flex-end',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.cream,
    marginTop: 4,
    marginBottom: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF1F3',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FFD6DC',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
    overflow: 'hidden',
  },
  errorAccentBar: {
    width: 4,
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.danger,
    marginRight: 10,
  },
  errorText: {
    flex: 1,
  },

  // --- Security Trust Card ---
  securityCard: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  shieldIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityTitle: {
    fontWeight: '600',
    marginBottom: 2,
  },

  // --- Bottom Switch Link ---
  switch: {
    alignItems: 'center',
    paddingVertical: 20,
    marginTop: 'auto',
    gap: 4,
  },
  switchActionText: {
    marginTop: 2,
  },
});