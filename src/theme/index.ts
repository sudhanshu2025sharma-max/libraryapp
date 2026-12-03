// theme.ts
import { Easing, Platform } from 'react-native';

export const colors = {
  // Crisp light canvas and surfaces
  ink: '#0F172A',
  cream: '#F6F8FC',
  surface: '#FFFFFF',
  surfaceMuted: '#EFF3F9',
  line: '#E6ECF5',
  muted: '#5B677A',
  faint: '#8D99AE',

  // Primary energetic cobalt blue
  forest: '#1E56F0',
  forestDark: '#153EB5',
  moss: '#4361EE',
  pale: '#EBF1FF',
  paleStrong: '#D5E2FF',

  // Clean semantic and soft icon-tint accents
  gold: '#F59E0B',
  amberSoft: '#FEF3DC',
  coralSoft: '#FDECEC',
  success: '#0D9F6E',
  successSoft: '#E6F7F0',
  danger: '#E5484D',

  // Overlays
  shade: 'rgba(15, 23, 42, 0.45)',
  shadeStrong: 'rgba(15, 23, 42, 0.68)',
  glass: 'rgba(255, 255, 255, 0.2)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  sheet: 30,
} as const;

export const fonts: { regular?: string; medium?: string; bold?: string } = {
  regular: undefined,
  medium: undefined,
  bold: undefined,
};

export const typography = {
  tiny: { fontSize: 10, lineHeight: 14, fontWeight: '700' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '600' as const },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '700' as const },
  cardTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700' as const },
  section: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  hero: { fontSize: 38, lineHeight: 44, fontWeight: '700' as const },
} as const;

export const motion = {
  quick: 160,
  normal: 240,
  easing: Easing.out(Easing.cubic),
  spring: {
    damping: 22,
    stiffness: 260,
    mass: 0.85,
  },
  pressScale: 0.965,
} as const;

export const shadows = {
  heroBook: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.08,
      shadowRadius: 20,
    },
    android: { elevation: 6 },
    default: {},
  }),
  floatingCard: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 14,
    },
    android: { elevation: 3 },
    default: {},
  }),
  segmentThumb: Platform.select({
    ios: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
    },
    android: { elevation: 2 },
    default: {},
  }),
};