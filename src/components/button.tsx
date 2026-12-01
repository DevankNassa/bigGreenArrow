import { Pressable, StyleSheet, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, ToneColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'destructive' | 'plain' | 'outline';
  /** Smaller padding, for inline controls like steppers. */
  compact?: boolean;
};

export function Button({ label, variant = 'primary', compact = false, disabled, ...rest }: ButtonProps) {
  const theme = useTheme();
  const background = {
    primary: theme.ink,
    secondary: theme.backgroundElement,
    destructive: ToneColors.red,
    plain: 'transparent',
    outline: 'transparent',
  }[variant];
  const filled = variant === 'primary' || variant === 'destructive';

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'plain' && styles.plain,
        variant === 'outline' && [styles.outline, { borderColor: theme.text }],
        compact && styles.compact,
        { backgroundColor: background, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
      {...rest}>
      <ThemedText
        type="smallBold"
        style={[
          (filled || variant === 'outline') && styles.filledLabel,
          filled && { color: variant === 'primary' ? theme.onInk : '#ffffff' },
        ]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: 999,
    alignItems: 'center',
  },
  compact: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  plain: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  // Two points less padding, for the border.
  outline: {
    borderWidth: 2,
    paddingHorizontal: Spacing.four - 2,
    paddingVertical: Spacing.three - 2,
  },
  filledLabel: {
    fontSize: 16,
  },
});
