import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { colors } from '../theme';

const IITD_LOGO = require('../../assets/iitdlogo.png');

// Add or edit as many motivational quotes as you like here.
// A new quote is shown each time the user opens the book.
export const MOTIVATIONAL_QUOTES: string[] = [
  'You are doing absolutely fine. Take a deep breath progress is built one quiet page at a time.',
  'Even on slow days, showing up counts. Be gentle with yourself; you belong here at IIT Delhi.',
  'It is okay to pause and rest. Your worth is never measured by a single exam or deadline.',
  'Every great mind once sat where you are, unsure of the next step. Trust your pace.',
  'One chapter, one idea, one step at a time. You have already overcome so much to be here.',
  'Hard days do not erase your capability. Take your time this library is always your space.',
  'Do not compare your chapter one to someone else’s chapter twenty. You are right on time.',
];

const PAGE_WIDTH = 134;
const PAGE_HEIGHT = 176;
const SPREAD_WIDTH = PAGE_WIDTH * 2;

export function WelcomeScreen({
  onSignIn,
  onSignUp,
  onGuest,
}: {
  onSignIn: () => void;
  onSignUp: () => void;
  onGuest: () => void;
}) {
  const safe = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.fill}
      showsVerticalScrollIndicator={false}
      bounces={false}
      contentContainerStyle={[
        styles.content,
        { paddingTop: safe.top + 16, paddingBottom: safe.bottom + 20 },
      ]}
    >
      <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
      <AnimatedWelcomeScene
        onSignIn={onSignIn}
        onSignUp={onSignUp}
        onGuest={onGuest}
      />
    </ScrollView>
  );
}

function AnimatedWelcomeScene({
  onSignIn,
  onSignUp,
  onGuest,
}: {
  onSignIn: () => void;
  onSignUp: () => void;
  onGuest: () => void;
}) {
  const [isBookOpen, setIsBookOpen] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [typedText, setTypedText] = useState('');
  const [showCursor, setShowCursor] = useState(true);

  // --- Entrance Animation Values ---
  const archIntro = useRef(new Animated.Value(0)).current;
  const stemBooksIntro = useRef(new Animated.Value(0)).current;
  const dockIntro = useRef(new Animated.Value(0)).current;
  const copyIntro = useRef(new Animated.Value(0)).current;
  const actionsIntro = useRef(new Animated.Value(0)).current;

  // --- 3D Book Page-Turn Progress (0 = Closed, 1 = Open Spread) ---
  const openProgress = useRef(new Animated.Value(0)).current;

  // --- Continuous Ambient Floating ---
  const levitate = useRef(new Animated.Value(0)).current;
  const stemFloat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const smoothInOut = Easing.inOut(Easing.sin);
    const silkyOut = Easing.out(Easing.cubic);

    // 1. Staggered Smooth Entrance
    Animated.stagger(150, [
      Animated.timing(archIntro, {
        toValue: 1,
        duration: 800,
        easing: silkyOut,
        useNativeDriver: true,
      }),
      Animated.timing(stemBooksIntro, {
        toValue: 1,
        duration: 1050,
        easing: silkyOut,
        useNativeDriver: true,
      }),
      Animated.timing(dockIntro, {
        toValue: 1,
        duration: 900,
        easing: silkyOut,
        useNativeDriver: true,
      }),
      Animated.timing(copyIntro, {
        toValue: 1,
        duration: 850,
        easing: smoothInOut,
        useNativeDriver: true,
      }),
      Animated.timing(actionsIntro, {
        toValue: 1,
        duration: 850,
        easing: smoothInOut,
        useNativeDriver: true,
      }),
    ]).start();

    // 2. Gentle Book Levitation
    Animated.loop(
      Animated.sequence([
        Animated.timing(levitate, {
          toValue: 1,
          duration: 2800,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
        Animated.timing(levitate, {
          toValue: 0,
          duration: 2800,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
      ]),
    ).start();

    // 3. STEM Background Books Subtle Float
    Animated.loop(
      Animated.sequence([
        Animated.timing(stemFloat, {
          toValue: 1,
          duration: 3400,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
        Animated.timing(stemFloat, {
          toValue: 0,
          duration: 3400,
          easing: smoothInOut,
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [
    actionsIntro,
    archIntro,
    copyIntro,
    dockIntro,
    levitate,
    stemBooksIntro,
    stemFloat,
  ]);

  // Blinking Typewriter Cursor
  useEffect(() => {
    if (!isBookOpen) {
      return;
    }
    const timer = setInterval(() => {
      setShowCursor(prev => !prev);
    }, 450);
    return () => clearInterval(timer);
  }, [isBookOpen]);

  // Typewriter Effect for Current Motivational Quote
  useEffect(() => {
    if (!isBookOpen) {
      setTypedText('');
      return;
    }

    const activeQuote =
      MOTIVATIONAL_QUOTES[quoteIndex % MOTIVATIONAL_QUOTES.length];
    let charIndex = 0;
    let typeInterval: ReturnType<typeof setInterval> | null = null;

    const startDelay = setTimeout(() => {
      typeInterval = setInterval(() => {
        charIndex += 1;
        setTypedText(activeQuote.slice(0, charIndex));
        if (charIndex >= activeQuote.length && typeInterval) {
          clearInterval(typeInterval);
        }
      }, 24);
    }, 480);

    return () => {
      clearTimeout(startDelay);
      if (typeInterval) {
        clearInterval(typeInterval);
      }
    };
  }, [isBookOpen, quoteIndex]);

  const handleToggleBook = () => {
    const nextOpen = !isBookOpen;

    // Advance to the next quote whenever the book is closed so a fresh one awaits next open
    if (!nextOpen) {
      setQuoteIndex(prev => (prev + 1) % MOTIVATIONAL_QUOTES.length);
    }

    setIsBookOpen(nextOpen);

    Animated.timing(openProgress, {
      toValue: nextOpen ? 1 : 0,
      duration: 850,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  // --- 3D Page-Turning Interpolations ---
  const spreadCenterShiftX = openProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-PAGE_WIDTH / 2, 0],
  });
  const bookTiltZ = openProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['-4deg', '0deg'],
  });
  const heroFloatY = levitate.interpolate({
    inputRange: [0, 1],
    outputRange: [3, -8],
  });

  // 1. Blue Hardcover 3D Turn (0deg -> -168deg around the central spine)
  const coverRotateY = openProgress.interpolate({
    inputRange: [0, 0.78],
    outputRange: ['0deg', '-168deg'],
    extrapolate: 'clamp',
  });
  // Front book icon visible while closed (0 -> 90deg)
  const coverFrontOpacity = openProgress.interpolate({
    inputRange: [0, 0.36, 0.42],
    outputRange: [1, 1, 0],
    extrapolate: 'clamp',
  });
  // IITD Logo on the inner blue cover visible once turned past 90deg
  const coverInsideLogoOpacity = openProgress.interpolate({
    inputRange: [0.38, 0.52, 1],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  });

  // 2. First Paper Sheet 3D Turn
  const sheetOneRotateY = openProgress.interpolate({
    inputRange: [0.1, 0.88],
    outputRange: ['0deg', '-160deg'],
    extrapolate: 'clamp',
  });

  // 3. Second Paper Sheet 3D Turn
  const sheetTwoRotateY = openProgress.interpolate({
    inputRange: [0.22, 1],
    outputRange: ['0deg', '-152deg'],
    extrapolate: 'clamp',
  });

  // --- STEM Background Books Interpolations ---
  const physicsSlideX = stemBooksIntro.interpolate({
    inputRange: [0, 1],
    outputRange: [44, 0],
  });
  const physicsOpenLiftY = openProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -16],
  });
  const physicsRotate = stemFloat.interpolate({
    inputRange: [0, 1],
    outputRange: ['-15deg', '-18deg'],
  });

  const csSlideX = stemBooksIntro.interpolate({
    inputRange: [0, 1],
    outputRange: [-44, 0],
  });
  const csOpenLiftY = openProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -16],
  });
  const csRotate = stemFloat.interpolate({
    inputRange: [0, 1],
    outputRange: ['14deg', '17deg'],
  });

  // Reactive Floor Shadow
  const shadowScaleX = openProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.45],
  });
  const shadowOpacity = levitate.interpolate({
    inputRange: [0, 1],
    outputRange: [0.15, 0.07],
  });

  // Section Entrances
  const dockSlideY = dockIntro.interpolate({
    inputRange: [0, 1],
    outputRange: [20, 0],
  });
  const copySlideY = copyIntro.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const actionsSlideY = actionsIntro.interpolate({
    inputRange: [0, 1],
    outputRange: [22, 0],
  });

  return (
    <View style={styles.scene}>
      {/* Top Bar */}
      <Animated.View style={[styles.topBar, { opacity: archIntro }]}>
        <Brand />
        <Pressable onPress={handleToggleBook} style={styles.tapHintBadge}>
          <View
            style={[
              styles.hintDot,
              { backgroundColor: isBookOpen ? colors.gold : colors.forest },
            ]}
          />
          <AppText variant="tiny" color="ink">
            {isBookOpen ? 'CLOSE BOOK' : 'OPEN FOR A NOTE'}
          </AppText>
        </Pressable>
      </Animated.View>

      {/* Centerpiece Stage */}
      <Animated.View style={[styles.art, { opacity: archIntro }]}>
        {/* Architectural Arch Backdrop */}
        <View style={styles.archOuterFrame} />
        <View style={styles.archPortal}>
          <View style={styles.archInnerGlowBlue} />
          <View style={styles.archInnerGlowWarm} />
        </View>

        {/* Interactive 3-Book Composition */}
        <Pressable onPress={handleToggleBook} style={styles.booksStage}>
          {/* STEM BOOK 1 (Left): Physics & Calculus */}
          <Animated.View
            style={[
              styles.leftStemAnchor,
              {
                opacity: stemBooksIntro,
                transform: [{ translateX: physicsSlideX }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.stemBookPhysics,
                {
                  transform: [
                    { translateY: physicsOpenLiftY },
                    { rotate: physicsRotate },
                  ],
                },
              ]}
            >
              <View style={styles.stemSpineDark} />
              <View style={styles.stemBookBody}>
                <AppText variant="tiny" color="surface">
                  ∫ f(x)dx
                </AppText>

                <View style={styles.physicsOrbitRing}>
                  <View style={styles.physicsNucleus} />
                </View>

                <View>
                  <AppText variant="tiny" color="surface">
                    PHYSICS &
                  </AppText>
                  <AppText variant="tiny" color="faint">
                    CALCULUS
                  </AppText>
                </View>
              </View>
            </Animated.View>
          </Animated.View>

          {/* STEM BOOK 2 (Right): Computer Science & Algorithms */}
          <Animated.View
            style={[
              styles.rightStemAnchor,
              {
                opacity: stemBooksIntro,
                transform: [{ translateX: csSlideX }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.stemBookCS,
                {
                  transform: [
                    { translateY: csOpenLiftY },
                    { rotate: csRotate },
                  ],
                },
              ]}
            >
              <View style={styles.stemSpineCoral} />
              <View style={styles.stemBookBody}>
                <AppText variant="tiny" color="ink">
                  01 · 10
                </AppText>

                <View style={styles.csGraphBox}>
                  <View style={styles.csNodeTop} />
                  <View style={styles.csEdgeLeft} />
                  <View style={styles.csEdgeRight} />
                  <View style={styles.csNodeBottomRow}>
                    <View style={styles.csNodeSmall} />
                    <View style={styles.csNodeSmall} />
                  </View>
                </View>

                <View>
                  <AppText variant="tiny" color="ink">
                    SYSTEMS &
                  </AppText>
                  <AppText variant="tiny" color="muted">
                    ALGORITHMS
                  </AppText>
                </View>
              </View>
            </Animated.View>
          </Animated.View>

          {/* CENTER HERO BOOK: 3D Spine-Hinged Page-Turning Book */}
          <Animated.View
            style={[
              styles.spreadContainer,
              {
                transform: [
                  { translateX: spreadCenterShiftX },
                  { translateY: heroFloatY },
                  { rotate: bookTiltZ },
                ],
              },
            ]}
          >
            {/* Right-Side Open Page (Motivational Quote Typewriter) */}
            <View style={styles.rightPageBase}>
              <View style={styles.rightPageStackEdge} />
              <View style={styles.rightPageSurface}>
                <View style={styles.centerSpineGutter} />
                <View style={styles.rightPageContent}>
                  <View style={styles.pageHeaderRow}>
                    <View style={styles.pageHeaderDot} />
                    <AppText variant="tiny" color="forest">
                      FOR YOU · #{quoteIndex + 1}
                    </AppText>
                  </View>

                  <View style={styles.typewriterArea}>
                    <AppText
                      variant="caption"
                      color="ink"
                      style={styles.typedText}
                    >
                      {typedText}
                      {isBookOpen && showCursor ? '|' : ''}
                    </AppText>
                  </View>

                  <View style={styles.pageFooterLine} />
                </View>
              </View>
            </View>

            {/* Turning Paper Sheet #2 (Creates fanned paper depth near spine) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.hingeLayer,
                {
                  zIndex: 2,
                  transform: [
                    { perspective: 1000 },
                    { rotateY: sheetTwoRotateY },
                  ],
                },
              ]}
            >
              <View style={styles.turningPaperLeaf} />
            </Animated.View>

            {/* Turning Paper Sheet #1 (Fluttering middle sheet) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.hingeLayer,
                {
                  zIndex: 3,
                  transform: [
                    { perspective: 1000 },
                    { rotateY: sheetOneRotateY },
                  ],
                },
              ]}
            >
              <View style={styles.turningPaperLeaf} />
            </Animated.View>

            {/* Turning Royal Blue Hardcover (Shows IITD Logo on the Blue Left Side when Open) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.hingeLayer,
                {
                  zIndex: 4,
                  transform: [
                    { perspective: 1000 },
                    { rotateY: coverRotateY },
                  ],
                },
              ]}
            >
              <View style={styles.frontHardcover}>
                <View style={styles.coverSpineGroove} />
                <View style={styles.bookmarkRibbon} />

                {/* OUTSIDE FRONT COVER (Visible when book is closed) */}
                <Animated.View
                  style={[
                    styles.coverEmblemWrap,
                    { opacity: coverFrontOpacity },
                  ]}
                >
                  <View style={styles.bookEmbossOuter}>
                  <View style={styles.iitdLogoHalo}>
                    <Image
                      source={IITD_LOGO}
                      style={styles.iitdLogoImage}
                      resizeMode="contain"
                    />
                  </View>
                  </View>
                  <AppText variant="tiny" color="surface">
                    IIT DELHI
                  </AppText>
                  <AppText variant="tiny" color="surface">
                    CENTRAL LIBRARY
                  </AppText>
                </Animated.View>

                {/* INSIDE BLUE LEFT PAGE (Reveals IIT Delhi Logo when book opens) */}
                <Animated.View
                  style={[
                    styles.insideBlueCoverWrap,
                    {
                      opacity: coverInsideLogoOpacity,
                      transform: [{ scaleX: -1 }],
                    },
                  ]}
                >
                  <View style={styles.iitdLogoHalo}>
                    <Image
                      source={IITD_LOGO}
                      style={styles.iitdLogoImage}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.insideCoverTextGroup}>
                    <AppText
                      variant="tiny"
                      color="surface"
                      style={styles.insideCoverTitle}
                    >
                      IIT DELHI
                    </AppText>
                    <View style={styles.insideCoverDivider} />
                    <AppText
                      variant="tiny"
                      color="surface"
                      style={styles.insideCoverSubtitle}
                    >
                      CENTRAL LIBRARY
                    </AppText>
                  </View>
                </Animated.View>
              </View>
            </Animated.View>
          </Animated.View>
        </Pressable>

        {/* Reactive Levitation Shadow */}
        <Animated.View
          style={[
            styles.levitationShadow,
            {
              opacity: shadowOpacity,
              transform: [{ scaleX: shadowScaleX }],
            },
          ]}
        />

        {/* Authentic Library Card Pedestal */}
        <Animated.View
          style={[
            styles.bottomDockWrap,
            {
              opacity: dockIntro,
              transform: [{ translateY: dockSlideY }],
            },
          ]}
        >
          <View style={styles.cardUnderlay} />
          <View style={styles.card}>
            <View style={styles.cardIconBadge}>
              <Icon name="card" color={colors.forest} />
            </View>
            <View style={styles.cardTextColumn}>
              <AppText variant="bodyMedium">
                Central Library IIT Delhi.
              </AppText>
              <AppText variant="caption" color="muted">
                Find · Research · Learn
              </AppText>
            </View>
          </View>
        </Animated.View>
      </Animated.View>

      {/* Hero Copy + Authentic Feature Pillars */}
      <Animated.View
        style={[
          styles.copySection,
          {
            opacity: copyIntro,
            transform: [{ translateY: copySlideY }],
          },
        ]}
      >
        <AppText variant="hero" style={styles.title}>
          Make room for{'\n'}your next idea.
        </AppText>
        <AppText color="muted" style={styles.subtitle}>
          Explore the collection, manage your membership and keep your library
          close.
        </AppText>

        {/* Authentic 3-Pillar Strip */}
        <View style={styles.pillarsRow}>
          <View style={styles.pillarChip}>
            <Icon name="book" size={16} color={colors.forest} />
            <AppText variant="caption" color="ink">
              Collection
            </AppText>
          </View>
          <View style={styles.pillarChip}>
            <Icon name="card" size={16} color={colors.forest} />
            <AppText variant="caption" color="ink">
              Membership
            </AppText>
          </View>
          <View style={styles.pillarChip}>
            <Icon name="library" size={16} color={colors.forest} />
            <AppText variant="caption" color="ink">
              Research
            </AppText>
          </View>
        </View>
      </Animated.View>

      {/* Clubbed 3-Button Group: Button 1 on Top, Button 2 & Button 3 Side-by-Side */}
      <Animated.View
        style={[
          styles.actionsClub,
          {
            opacity: actionsIntro,
            transform: [{ translateY: actionsSlideY }],
          },
        ]}
      >
        <AppButton label="Sign in with Kerberos" onPress={onSignIn} />

        <View style={styles.secondaryButtonsRow}>
          <View style={styles.halfButtonSlot}>
            <AppButton
              label="Membership"
              onPress={onSignUp}
              outline
              style={styles.singleLineButton}
            />
          </View>
          <View style={styles.halfButtonSlot}>
            <AppButton
              label="Explore guest"
              onPress={onGuest}
              outline
              style={styles.singleLineButton}
            />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    paddingHorizontal: 22,
    flexGrow: 1,
  },
  scene: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tapHintBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
  },
  hintDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  // --- Centerpiece Stage ---
  art: {
    height: 292,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: 10,
  },
  archOuterFrame: {
    position: 'absolute',
    top: 0,
    width: 274,
    height: 250,
    borderTopLeftRadius: 137,
    borderTopRightRadius: 137,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    borderWidth: 1,
    borderColor: colors.line,
  },
  archPortal: {
    position: 'absolute',
    top: 8,
    width: 254,
    height: 234,
    borderTopLeftRadius: 127,
    borderTopRightRadius: 127,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    backgroundColor: colors.pale,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  archInnerGlowBlue: {
    position: 'absolute',
    top: 18,
    width: 186,
    height: 186,
    borderRadius: 93,
    backgroundColor: '#DCE8FF',
  },
  archInnerGlowWarm: {
    position: 'absolute',
    top: 14,
    right: -12,
    width: 106,
    height: 106,
    borderRadius: 53,
    backgroundColor: '#FFE5DF',
  },

  // --- Interactive Books Stage ---
  booksStage: {
    width: '100%',
    height: 204,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },

  // Left STEM Book: Physics & Calculus
  leftStemAnchor: {
    position: 'absolute',
    left: 18,
    top: 22,
    zIndex: 1,
  },
  stemBookPhysics: {
    width: 104,
    height: 148,
    borderRadius: 14,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.surface,
    elevation: 4,
  },
  stemSpineDark: {
    width: 9,
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  stemBookBody: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    justifyContent: 'space-between',
  },
  physicsOrbitRing: {
    width: 44,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.gold,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-24deg' }],
  },
  physicsNucleus: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },

  // Right STEM Book: Computer Science & Algorithms
  rightStemAnchor: {
    position: 'absolute',
    right: 18,
    top: 22,
    zIndex: 1,
  },
  stemBookCS: {
    width: 104,
    height: 148,
    borderRadius: 14,
    backgroundColor: '#FFDCD5',
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.surface,
    elevation: 4,
  },
  stemSpineCoral: {
    width: 9,
    height: '100%',
    backgroundColor: 'rgba(20, 33, 61, 0.08)',
  },
  csGraphBox: {
    width: 44,
    height: 36,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  csNodeTop: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.forest,
  },
  csEdgeLeft: {
    position: 'absolute',
    top: 8,
    left: 12,
    width: 2,
    height: 20,
    backgroundColor: colors.ink,
    transform: [{ rotate: '24deg' }],
  },
  csEdgeRight: {
    position: 'absolute',
    top: 8,
    right: 12,
    width: 2,
    height: 20,
    backgroundColor: colors.ink,
    transform: [{ rotate: '-24deg' }],
  },
  csNodeBottomRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  csNodeSmall: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.ink,
  },

  // --- Center 3D Spine-Hinged Book Spread ---
  spreadContainer: {
    width: SPREAD_WIDTH,
    height: PAGE_HEIGHT,
    zIndex: 3,
  },
  rightPageBase: {
    position: 'absolute',
    left: PAGE_WIDTH,
    top: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    zIndex: 1,
  },
  rightPageStackEdge: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    borderTopRightRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: colors.moss,
  },
  rightPageSurface: {
    flex: 1,
    borderTopRightRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: '#FFFDF9',
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    overflow: 'hidden',
    elevation: 6,
  },
  centerSpineGutter: {
    width: 7,
    height: '100%',
    backgroundColor: '#E6ECF7',
  },
  rightPageContent: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 9,
    justifyContent: 'space-between',
  },
  pageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pageHeaderDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold,
  },
  typewriterArea: {
    flex: 1,
    justifyContent: 'center',
  },
  typedText: {
    fontSize: 10.5,
    lineHeight: 14.5,
  },
  pageFooterLine: {
    width: '100%',
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.line,
  },

  // 3D Spine-Hinged Turning Layers
  hingeLayer: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SPREAD_WIDTH,
    height: PAGE_HEIGHT,
  },
  turningPaperLeaf: {
    position: 'absolute',
    left: PAGE_WIDTH,
    top: 3,
    width: PAGE_WIDTH - 3,
    height: PAGE_HEIGHT - 6,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
    backgroundColor: '#FFFDF9',
    borderWidth: 1,
    borderColor: colors.line,
  },

  // Front Hardcover & Blue Inside Left Page
  frontHardcover: {
    position: 'absolute',
    left: PAGE_WIDTH,
    top: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    borderTopRightRadius: 15,
    borderBottomRightRadius: 15,
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
    backgroundColor: colors.forest,
    overflow: 'hidden',
    elevation: 8,
  },
  coverSpineGroove: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 10,
    backgroundColor: 'rgba(10, 22, 60, 0.28)',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 255, 255, 0.16)',
  },
  bookmarkRibbon: {
    position: 'absolute',
    top: 0,
    right: 16,
    width: 11,
    height: 20,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.gold,
  },
  coverEmblemWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingLeft: 8,
  },
  bookEmbossOuter: {
    marginTop: 12,
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookEmbossInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Inside Left Blue Page (With IITD Logo)
  insideBlueCoverWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 10,
    gap: 12,
  },
  iitdLogoHalo: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  iitdLogoImage: {
    width: 58,
    height: 58,
  },
  insideCoverTextGroup: {
    alignItems: 'center',
    gap: 4,
  },
  insideCoverTitle: {
    letterSpacing: 1.2,
  },
  insideCoverDivider: {
    width: 28,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: colors.gold,
  },
  insideCoverSubtitle: {
    fontSize: 8.5,
    opacity: 0.88,
  },

  // --- Shadow & Bottom Card ---
  levitationShadow: {
    width: 124,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.ink,
    marginTop: 2,
    marginBottom: 4,
  },
  bottomDockWrap: {
    width: '100%',
    alignItems: 'center',
    zIndex: 5,
  },
  cardUnderlay: {
    position: 'absolute',
    bottom: -5,
    width: '84%',
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.pale,
    borderWidth: 1,
    borderColor: colors.line,
  },
  card: {
    width: '94%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    elevation: 5,
  },
  cardIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTextColumn: {
    flex: 1,
  },

  // --- Copy & Authentic Pillars ---
  copySection: {
    marginTop: 12,
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
  },
  pillarsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  pillarChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
  },

  // --- Clubbed 3-Button Group ---
  actionsClub: {
    marginTop: 14,
    gap: 10,
  },
  secondaryButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfButtonSlot: {
    flex: 1,
  },
  singleLineButton: {
    paddingHorizontal: 4,
  },
});