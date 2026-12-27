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

/**
 * Staggered fade + gentle slide/scale entrance running strictly on the native UI thread (60fps).
 */
export function RyvvFadeSlide({
  children,
  delay = 0,
  distance = 16,
  duration = 420,
  scaleFrom = 1,
  slideX = 0,
  style
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  duration?: number;
  scaleFrom?: number;
  slideX?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;
  const translateX = useRef(new Animated.Value(slideX)).current;
  const scale = useRef(new Animated.Value(scaleFrom)).current;

  useEffect(() => {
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
        tension: 68,
        friction: 11,
        useNativeDriver: true
      })
    ];

    if (slideX !== 0) {
      anims.push(
        Animated.spring(translateX, {
          toValue: 0,
          delay,
          tension: 56,
          friction: 10,
          useNativeDriver: true
        })
      );
    }

    if (scaleFrom !== 1) {
      anims.push(
        Animated.spring(scale, {
          toValue: 1,
          delay,
          tension: 65,
          friction: 9,
          useNativeDriver: true
        })
      );
    }

    const composite = Animated.parallel(anims);
    composite.start();
    return () => composite.stop();
  }, [delay, distance, duration, opacity, scale, scaleFrom, slideX, translateX, translateY]);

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
 * Tactile spring-scale press wrapper with optional native haptic feedback.
 */
export function RyvvPressableScale({
  children,
  onPress,
  disabled,
  scaleTo = 0.965,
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
      tension: 260,
      friction: 18,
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
 * Expanding concentric radar beacon for live driver matching, city live indicator & active rides.
 */
export function RyvvPulseBeacon({
  color,
  size = 10,
  ringScale = 2.6,
  duration = 1750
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
    opacity: anim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.55, 0.16, 0] }),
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
  height = 3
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
        duration: 1550,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true
      })
    );
    anim.start();
    return () => anim.stop();
  }, [progress, trackWidth]);

  const beamWidth = Math.max(54, trackWidth * 0.34);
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
 * Gentle, calm continuous micro-levitation for 3D vehicle heroes.
 */
export function RyvvFloatStage({
  children,
  amplitude = 3.5,
  duration = 2800,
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
    scale.setValue(1.09);
    Animated.spring(scale, {
      toValue: 1,
      tension: 210,
      friction: 11,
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
      tension: 135,
      friction: 16,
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

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center"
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
  }
});
