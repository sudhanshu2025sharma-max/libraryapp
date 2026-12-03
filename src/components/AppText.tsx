import React from 'react';
import {Text, TextProps} from 'react-native';
import {colors, fonts, typography} from '../theme';

type Props = TextProps & {
  variant?: keyof typeof typography;
  color?: keyof typeof colors;
  weight?: keyof typeof fonts;
};

export function AppText({variant = 'body', color = 'ink', weight, style, ...props}: Props) {
  const family = fonts[weight || (variant === 'title' || variant === 'hero' || variant === 'section' || variant === 'cardTitle' ? 'bold' : 'regular')];
  return <Text {...props} style={[typography[variant], {color: colors[color], fontFamily: family}, style]} />;
}
