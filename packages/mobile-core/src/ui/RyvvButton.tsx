import React, { useEffect, useId, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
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
  const [boxSize, setBoxSize] = useState<{ width: number; height: number } | null>(null);
  const pressScale = useRef(new Animated.Value(1)).current;
  const sheenProgress = useRef(new Animated.Value(0)).current;

  const isDisabled = disabled || loading;
  const isPrimary = variant === "primary";

  useEffect(() => {
    if (!isPrimary || isDisabled || !boxSize) return;
    sheenProgress.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2600),
        Animated.timing(sheenProgress, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(sheenProgress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [boxSize, isDisabled, isPrimary, sheenProgress]);

  const animatePress = (toValue: number) => {
    Animated.spring(pressScale, {
      toValue,
      tension: 260,
      friction: 18,
      useNativeDriver: true
    }).start();
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setBoxSize((prev) =>
        prev && Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { width, height }
      );
    }
  };

  const handlePress = () => {
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    onPress();
  };

  const bg =
    variant === "primary"
      ? theme.brand.gradientFrom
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
    <Animated.View style={[{ transform: [{ scale: pressScale }] }, style]}>
      <Pressable
        onPress={handlePress}
        onPressIn={() => {
          if (!isDisabled) animatePress(0.968);
        }}
        onPressOut={() => animatePress(1)}
        onLayout={isPrimary ? handleLayout : undefined}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => [
          styles.outer,
          isPrimary && {
            shadowColor: theme.brand.gradientFrom,
            shadowOpacity: pressed ? 0.16 : 0.28,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 5 },
            elevation: 5
          },
          {
            backgroundColor: bg,
            borderColor,
            borderWidth: variant === "secondary" ? 1 : 0,
            opacity: isDisabled ? 0.52 : pressed ? 0.92 : 1,
            borderRadius: isPrimary ? RYVV_RADII.pill : RYVV_RADII.input
          }
        ]}
      >
        {isPrimary && boxSize ? (
          <>
            <Svg
              pointerEvents="none"
              width={Math.ceil(boxSize.width)}
              height={Math.ceil(boxSize.height)}
              style={styles.gradientFill}
            >
              <Defs>
                <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={theme.brand.gradientFrom} />
                  <Stop offset="100%" stopColor={theme.brand.gradientTo} />
                </LinearGradient>
              </Defs>
              <Rect
                x="0"
                y="0"
                width={Math.ceil(boxSize.width)}
                height={Math.ceil(boxSize.height)}
                fill={`url(#${gradientId})`}
              />
            </Svg>
            {!isDisabled ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.sheenBand,
                  {
                    transform: [
                      {
                        translateX: sheenProgress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [-90, boxSize.width + 90]
                        })
                      },
                      { skewX: "-22deg" }
                    ]
                  }
                ]}
              />
            ) : null}
          </>
        ) : null}

        <View style={styles.content}>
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
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: {
    minHeight: Math.max(50, RYVV_TOUCH_TARGETS.minPx),
    overflow: "hidden",
    position: "relative",
    justifyContent: "center"
  },
  gradientFill: {
    position: "absolute",
    top: 0,
    left: 0
  },
  sheenBand: {
    position: "absolute",
    top: -10,
    bottom: -10,
    left: 0,
    width: 64,
    backgroundColor: "rgba(255, 255, 255, 0.22)"
  },
  content: {
    paddingHorizontal: 22,
    paddingVertical: 13,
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
