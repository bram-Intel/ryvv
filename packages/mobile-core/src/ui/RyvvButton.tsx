import React from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle
} from "react-native";
import * as Haptics from "expo-haptics";
import { RYVV_RADII, RYVV_TOUCH_TARGETS } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

export type RyvvButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function RyvvButton({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  leftIcon,
  rightIcon,
  style,
  accessibilityLabel
}: {
  label: string;
  onPress: () => void;
  variant?: RyvvButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { theme } = useRyvvTheme();
  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    onPress();
  };

  const bg =
    variant === "primary"
      ? theme.brand.primary
      : variant === "danger"
        ? theme.semantic.dangerText
        : variant === "secondary"
          ? theme.bg.surfaceElevated
          : "transparent";

  const borderColor =
    variant === "secondary"
      ? theme.border.strong
      : variant === "ghost"
        ? "transparent"
        : bg;

  const textColor =
    variant === "primary" || variant === "danger"
      ? theme.text.onBrand
      : variant === "secondary"
        ? theme.text.primary
        : theme.text.brandAccent;

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === "secondary" ? 1 : 0,
          opacity: isDisabled ? 0.52 : pressed ? 0.88 : 1,
          borderRadius: variant === "primary" ? RYVV_RADII.pill : RYVV_RADII.input
        },
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {leftIcon}
          <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
            {label}
          </Text>
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: Math.max(48, RYVV_TOUCH_TARGETS.minPx),
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  label: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2
  }
});
