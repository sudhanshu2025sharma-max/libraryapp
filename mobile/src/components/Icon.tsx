import React from 'react';
import { Image } from 'react-native';
import { colors } from '../theme';
const sources = {
  home: require('../../assets/icons/home.png'),
  search: require('../../assets/icons/search.png'),
  book: require('../../assets/icons/book.png'),
  user: require('../../assets/icons/user.png'),
  card: require('../../assets/icons/card.png'),
  activity: require('../../assets/icons/activity.png'),
  arrowRight: require('../../assets/icons/arrow-right.png'),
  arrowLeft: require('../../assets/icons/arrow-left.png'),
  chevron: require('../../assets/icons/chevron.png'),
  camera: require('../../assets/icons/camera.png'),
  edit: require('../../assets/icons/edit.png'),
  logout: require('../../assets/icons/logout.png'),
  check: require('../../assets/icons/check.png'),
  shield: require('../../assets/icons/shield.png'),
  library: require('../../assets/icons/library.png'),
  alert: require('../../assets/icons/alert.png'),
  download: require('../../assets/icons/download.png'),
  close: require('../../assets/icons/close.png'),
  eye: require('../../assets/icons/eye.png'),
};
export type IconName = keyof typeof sources;
export function Icon({
  name,
  size = 24,
  color = colors.ink,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  return (
    <Image
      accessible={false}
      source={sources[name]}
      style={{ width: size, height: size, tintColor: color }}
    />
  );
}
