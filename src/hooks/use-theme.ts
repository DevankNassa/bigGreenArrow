/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { createContext, use } from 'react';

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** Overrides the system's light or dark mode, for trying both on sample data. Null follows the system. */
export const ForcedScheme = createContext<'light' | 'dark' | null>(null);

export function useTheme() {
  const system = useColorScheme();
  const scheme = use(ForcedScheme) ?? system;
  const theme = scheme === 'dark' ? 'dark' : 'light';

  return Colors[theme];
}
