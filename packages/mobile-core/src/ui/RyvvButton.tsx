import React, { useId } from "react";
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
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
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
  const rawId = useId();
  const gradientId = `ryvv-btn-grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isDisabled = disabled || loading;
  const isPrimary = variant === "primary";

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
        isPrimary && {
          shadowColor: theme.brand.gradientFrom,
          shadowOpacity: 0.28,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 5 },
          elevation: 5
        },
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === "secondary" ? 1 : 0,
          opacity: isDisabled ? 0.52 : pressed ? 0.88 : 1,
          borderRadius: isPrimary ? RYVV_RADII.pill : RYVV_RADII.input
        },
        style
      ]}
    >
      {isPrimary ? (
        <Svg
          pointerEvents="none"
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={theme.brand.gradientFrom} />
              <Stop offset="1" stopColor={theme.brand.gradientTo} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradientId})`} />
        </Svg>
      ) : null}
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
    gap: 8,
    overflow: "hidden",
    position: "relative"
  },
  label: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.2
  }
});
