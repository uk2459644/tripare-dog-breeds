import { useColorScheme } from 'react-native';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  warn: string;
  warnBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
}

export const lightTheme: Theme = {
  dark: false,
  bg: '#F6F4EF',
  surface: '#FFFFFF',
  surfaceAlt: '#EFEBE3',
  text: '#1D1B16',
  textMuted: '#6B665C',
  border: '#E0DAD0',
  primary: '#B4532A',
  onPrimary: '#FFFFFF',
  warn: '#7A4E00',
  warnBg: '#FFF0CC',
  danger: '#8A1C1C',
  dangerBg: '#FDE3E1',
  info: '#1F4D7A',
  infoBg: '#E1EEFA',
};

export const darkTheme: Theme = {
  dark: true,
  bg: '#14120F',
  surface: '#1F1C17',
  surfaceAlt: '#2A261F',
  text: '#F3EEE4',
  textMuted: '#A59E90',
  border: '#37322A',
  primary: '#E58A5B',
  onPrimary: '#1A0F08',
  warn: '#FFD98A',
  warnBg: '#3B2D0A',
  danger: '#FFB4AB',
  dangerBg: '#431412',
  info: '#A9D1F5',
  infoBg: '#14293D',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
