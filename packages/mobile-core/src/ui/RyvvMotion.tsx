import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle
} from "react-native";
import * as Haptics from "expo-haptics";
import { useRyvvTheme } from "../theme/ThemeProvider";

/**
 * Staggered fade + visible spring slide/scale entrance on the native UI thread (60fps).
 * Pass `triggerKey` (e.g., from tab focus) to replay gracefully when revisiting a screen.
 */
export function RyvvFadeSlide({
  children,
  delay = 0,
  distance = 22,
  duration = 460,
  scaleFrom = 1,
  slideX = 0,
  triggerKey,
  style
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  duration?: number;
  scaleFrom?: number;
  slideX?: number;
  triggerKey?: string | number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;
  const translateX = useRef(new Animated.Value(slideX)).current;
  const scale = useRef(new Animated.Value(scaleFrom)).current;

  useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(distance);
    translateX.setValue(slideX);
    scale.setValue(scaleFrom);

    const anims: Animated.CompositeAnimation[] = [
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        tension: 56,
        friction: 10,
        useNativeDriver: true
      })
    ];

    if (slideX !== 0) {
      anims.push(
        Animated.spring(translateX, {
          toValue: 0,
          delay,
          tension: 48,
          friction: 9,
          useNativeDriver: true
        })
      );
    }

    if (scaleFrom !== 1) {
      anims.push(
        Animated.spring(scale, {
          toValue: 1,
          delay,
          tension: 58,
          friction: 9,
          useNativeDriver: true
        })
      );
    }

    const composite = Animated.parallel(anims);
    composite.start();
    return () => composite.stop();
  }, [delay, distance, duration, opacity, scale, scaleFrom, slideX, translateX, translateY, triggerKey]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }, { translateX }, { scale }]
        }
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Smooth bottom-sheet upward spring glide (waits briefly so native route slide doesn't hide it).
 */
export function RyvvSheetEntrance({
  children,
  delay = 110,
  onLayout,
  style
}: {
  children: React.ReactNode;
  delay?: number;
  onLayout?: (event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const translateY = useRef(new Animated.Value(180)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 300,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        tension: 54,
        friction: 10,
        useNativeDriver: true
      })
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View
      onLayout={onLayout}
      style={[style, { opacity, transform: [{ translateY }] }]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Tactile spring-scale press wrapper with optional native haptic feedback.
 */
export function RyvvPressableScale({
  children,
  onPress,
  disabled,
  scaleTo = 0.96,
  haptic = "selection",
  style,
  containerStyle,
  ...rest
}: Omit<PressableProps, "style"> & {
  children: React.ReactNode;
  scaleTo?: number;
  haptic?: "selection" | "light" | "none";
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      tension: 250,
      friction: 16,
      useNativeDriver: true
    }).start();
  };

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale }] }]}>
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={(e) => {
          if (!disabled) animateTo(scaleTo);
          rest.onPressIn?.(e);
        }}
        onPressOut={(e) => {
          animateTo(1);
          rest.onPressOut?.(e);
        }}
        onPress={(e) => {
          if (!disabled && Platform.OS !== "web" && haptic !== "none") {
            if (haptic === "selection") {
              void Haptics.selectionAsync().catch(() => undefined);
            } else {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
            }
          }
          onPress?.(e);
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Sweeping shimmer skeleton loader running at 60fps on the native driver.
 */
export function RyvvSkeleton({
  width = "100%",
  height = 16,
  borderRadius = 10,
  style
}: {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useRyvvTheme();
  const [measuredWidth, setMeasuredWidth] = useState(140);
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    sweep.setValue(0);
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 1250,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      })
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);

  const bandWidth = Math.max(64, measuredWidth * 0.55);
  const translateX = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [-bandWidth, measuredWidth + bandWidth * 0.4]
  });

  const baseColor = isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(11, 79, 217, 0.08)";
  const highlightColor = isDark ? "rgba(56, 189, 248, 0.18)" : "rgba(255, 255, 255, 0.72)";

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - measuredWidth) > 2) setMeasuredWidth(w);
      }}
      style={[
        styles.skeletonBase,
        { width, height, borderRadius, backgroundColor: baseColor },
        style
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.skeletonSweep,
          {
            width: bandWidth,
            backgroundColor: highlightColor,
            transform: [{ translateX }, { skewX: "-18deg" }]
          }
        ]}
      />
    </View>
  );
}

/**
 * Large, luminous 3-ring radar sonar overlay centered over the visible map area during driver search.
 */
export function RyvvMapSonarOverlay({
  bottomInset,
  color
}: {
  bottomInset: number;
  color: string;
}) {
  const r1 = useRef(new Animated.Value(0)).current;
  const r2 = useRef(new Animated.Value(0)).current;
  const r3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const mk = (val: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(val, {
            toValue: 1,
            duration: 2100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true
          })
        ])
      );

    const a1 = mk(r1, 0);
    const a2 = mk(r2, 700);
    const a3 = mk(r3, 1400);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [r1, r2, r3]);

  const ringStyle = (val: Animated.Value) => ({
    position: "absolute" as const,
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: color,
    backgroundColor: color,
    opacity: val.interpolate({
      inputRange: [0, 0.2, 1],
      outputRange: [0, 0.24, 0]
    }),
    transform: [
      {
        scale: val.interpolate({
          inputRange: [0, 1],
          outputRange: [0.45, 3.6]
        })
      }
    ]
  });

  return (
    <View
      pointerEvents="none"
      style={[styles.mapSonarStage, { bottom: Math.max(bottomInset, 220) }]}
    >
      <View style={styles.mapSonarCenter}>
        <Animated.View style={ringStyle(r1)} />
        <Animated.View style={ringStyle(r2)} />
        <Animated.View style={ringStyle(r3)} />
      </View>
    </View>
  );
}

/**
 * Sleek horizontal electric-blue velocity streaks gliding behind the 3D vehicle hero on Welcome.
 */
export function RyvvVelocityStreaks({ color }: { color: string }) {
  const s1 = useRef(new Animated.Value(0)).current;
  const s2 = useRef(new Animated.Value(0)).current;
  const s3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const mk = (val: Animated.Value, duration: number, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration,
            easing: Easing.linear,
            useNativeDriver: true
          }),
          Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true })
        ])
      );
    const a1 = mk(s1, 1650, 0);
    const a2 = mk(s2, 2050, 520);
    const a3 = mk(s3, 1450, 960);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [s1, s2, s3]);

  const line = (val: Animated.Value, top: number, width: number, peakOpacity: number) => (
    <Animated.View
      style={{
        position: "absolute",
        top,
        width,
        height: 2,
        borderRadius: 2,
        backgroundColor: color,
        opacity: val.interpolate({
          inputRange: [0, 0.25, 0.75, 1],
          outputRange: [0, peakOpacity, peakOpacity, 0]
        }),
        transform: [
          {
            translateX: val.interpolate({
              inputRange: [0, 1],
              outputRange: [190, -190]
            })
          }
        ]
      }}
    />
  );

  return (
    <View pointerEvents="none" style={styles.streaksStage}>
      {line(s1, 34, 68, 0.42)}
      {line(s2, 62, 92, 0.28)}
      {line(s3, 88, 52, 0.36)}
    </View>
  );
}

/**
 * Expanding concentric radar beacon for live driver matching, city live indicator & active rides.
 */
export function RyvvPulseBeacon({
  color,
  size = 10,
  ringScale = 2.8,
  duration = 1650
}: {
  color: string;
  size?: number;
  ringScale?: number;
  duration?: number;
}) {
  const pulseA = useRef(new Animated.Value(0)).current;
  const pulseB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.timing(pulseA, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      })
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.delay(Math.round(duration * 0.45)),
        Animated.timing(pulseB, {
          toValue: 1,
          duration,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true
        })
      ])
    );
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
    };
  }, [duration, pulseA, pulseB]);

  const outerSize = Math.ceil(size * ringScale);

  const ringStyle = (anim: Animated.Value) => ({
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: color,
    opacity: anim.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0.65, 0.22, 0] }),
    transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, ringScale] }) }]
  });

  return (
    <View
      pointerEvents="none"
      style={{
        width: outerSize,
        height: outerSize,
        alignItems: "center",
        justifyContent: "center"
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.centered]}>
        <Animated.View style={ringStyle(pulseA)} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.centered]}>
        <Animated.View style={ringStyle(pulseB)} />
      </Animated.View>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color
        }}
      />
    </View>
  );
}

/**
 * Calm continuous velocity scanning beam for live ride matching states.
 */
export function RyvvScanBar({
  color,
  trackColor,
  height = 3.5
}: {
  color: string;
  trackColor: string;
  height?: number;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (trackWidth <= 0) return;
    progress.setValue(0);
    const anim = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1450,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true
      })
    );
    anim.start();
    return () => anim.stop();
  }, [progress, trackWidth]);

  const beamWidth = Math.max(64, trackWidth * 0.38);
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-beamWidth, Math.max(trackWidth, 1)]
  });

  return (
    <View
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={[
        styles.scanTrack,
        { backgroundColor: trackColor, height, borderRadius: height }
      ]}
    >
      {trackWidth > 0 ? (
        <Animated.View
          style={{
            width: beamWidth,
            height,
            borderRadius: height,
            backgroundColor: color,
            transform: [{ translateX }]
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Noticeable yet calm continuous micro-levitation for 3D vehicle heroes.
 */
export function RyvvFloatStage({
  children,
  amplitude = 5.5,
  duration = 2500,
  style
}: {
  children: React.ReactNode;
  amplitude?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: -amplitude,
          duration: Math.round(duration / 2),
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: Math.round(duration / 2),
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [amplitude, drift, duration]);

  return (
    <Animated.View style={[style, { transform: [{ translateY: drift }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Micro-spring pop whenever a numeric value changes (e.g., fare offer step +₦200 / -₦200).
 */
export function RyvvValuePop({
  triggerKey,
  children,
  style
}: {
  triggerKey: string | number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const firstMount = useRef(true);

  useEffect(() => {
    if (firstMount.current) {
      firstMount.current = false;
      return;
    }
    scale.setValue(1.13);
    Animated.spring(scale, {
      toValue: 1,
      tension: 195,
      friction: 9,
      useNativeDriver: true
    }).start();
  }, [scale, triggerKey]);

  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/**
 * Spring-gliding segmented pill highlight — smoothly slides horizontally between options.
 */
export function RyvvSlidingPillTrack({
  count,
  activeIndex,
  pillBackground,
  pillBorderColor,
  padding = 4,
  borderRadius = 14,
  style,
  children
}: {
  count: number;
  activeIndex: number;
  pillBackground: string;
  pillBorderColor: string;
  padding?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [innerWidth, setInnerWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const initialized = useRef(false);

  const segmentWidth = count > 0 && innerWidth > 0 ? innerWidth / count : 0;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const targetX = activeIndex * segmentWidth;
    if (!initialized.current) {
      initialized.current = true;
      translateX.setValue(targetX);
      return;
    }
    Animated.spring(translateX, {
      toValue: targetX,
      tension: 130,
      friction: 15,
      useNativeDriver: true
    }).start();
  }, [activeIndex, segmentWidth, translateX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextInner = Math.max(0, event.nativeEvent.layout.width - padding * 2 - 2);
    if (Math.abs(nextInner - innerWidth) > 0.5) {
      setInnerWidth(nextInner);
    }
  };

  return (
    <View onLayout={handleLayout} style={[styles.pillTrack, { padding }, style]}>
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingIndicator,
            {
              left: padding,
              top: padding,
              bottom: padding,
              width: segmentWidth,
              borderRadius,
              backgroundColor: pillBackground,
              borderColor: pillBorderColor,
              transform: [{ translateX }]
            }
          ]}
        />
      ) : null}
      {children}
    </View>
  );
}

/**
 * Pillowy, spring-animated RYVV toggle switch (replaces skinny default Android Switch).
 */
export function RyvvToggle({
  value,
  onValueChange,
  accessibilityLabel
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel?: string;
}) {
  const { theme, isDark } = useRyvvTheme();
  const knob = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(knob, {
      toValue: value ? 1 : 0,
      tension: 180,
      friction: 15,
      useNativeDriver: true
    }).start();
  }, [knob, value]);

  const translateX = knob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 20]
  });

  const handlePress = () => {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.toggleTrack,
        {
          backgroundColor: value
            ? theme.brand.primary
            : isDark
              ? "rgba(148, 163, 184, 0.28)"
              : "#CBD5E1"
        }
      ]}
    >
      <Animated.View
        style={[
          styles.toggleThumb,
          {
            transform: [{ translateX }]
          }
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center"
  },
  skeletonBase: {
    overflow: "hidden",
    position: "relative"
  },
  skeletonSweep: {
    position: "absolute",
    top: -12,
    bottom: -12,
    opacity: 0.75
  },
  mapSonarStage: {
    position: "absolute",
    top: 76,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4
  },
  mapSonarCenter: {
    width: 72,
    height: 72,
    alignItems: "center",
    justifyContent: "center"
  },
  streaksStage: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    overflow: "hidden"
  },
  scanTrack: {
    width: "100%",
    overflow: "hidden"
  },
  pillTrack: {
    flexDirection: "row",
    position: "relative"
  },
  slidingIndicator: {
    position: "absolute",
    borderWidth: 1
  },
  toggleTrack: {
    width: 52,
    height: 32,
    borderRadius: 16,
    padding: 4,
    justifyContent: "center"
  },
  toggleThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    shadowColor: "#040814",
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3
  }
});
