import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvVelocityMark } from "./RyvvIcons";

const TRIGGER_THRESHOLD = 62;
const MAX_PULL = 112;
const REST_REFRESH_HEIGHT = 64;
const MIN_REFRESH_DWELL_MS = 450;

/**
 * Isolated memoized curved-horizon header.
 * Subscribes to pullAnim internally so dragging NEVER re-renders ScrollView children.
 */
const RyvvPullHorizonHeader = memo(function RyvvPullHorizonHeader({
  pullAnim,
  breathAnim,
  refreshing
}: {
  pullAnim: Animated.Value;
  breathAnim: Animated.Value;
  refreshing: boolean;
}) {
  const { theme, isDark } = useRyvvTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [pullPx, setPullPx] = useState(0);
  const lastRoundedRef = useRef(0);

  useEffect(() => {
    const id = pullAnim.addListener(({ value }) => {
      const rounded = value < 0.75 ? 0 : Math.round(value);
      if (rounded !== lastRoundedRef.current) {
        lastRoundedRef.current = rounded;
        setPullPx(rounded);
      }
    });
    return () => pullAnim.removeListener(id);
  }, [pullAnim]);

  if (pullPx <= 1) return null;

  const screenWidth = Math.min(540, windowWidth);
  const thresholdHit = pullPx >= TRIGGER_THRESHOLD;
  const isEngaged = thresholdHit || refreshing;
  const progress = Math.min(1, pullPx / TRIGGER_THRESHOLD);
  const curveBaseY = Math.max(24, pullPx - 4);
  const peakLift = Math.min(28, progress * 24 + (refreshing ? 4 : 0));
  const curvePeakY = Math.max(4, curveBaseY - peakLift);
  const midX = screenWidth / 2;
  const horizonPath = `M 0 ${curveBaseY} C ${midX * 0.55} ${curveBaseY}, ${midX * 0.78} ${curvePeakY}, ${midX} ${curvePeakY} C ${midX * 1.22} ${curvePeakY}, ${midX * 1.45} ${curveBaseY}, ${screenWidth} ${curveBaseY}`;

  const breathScale = breathAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1.1]
  });

  const emblemScale = 0.55 + progress * 0.45;
  const emblemOpacity = Math.min(1, progress * 1.35);

  return (
    <View pointerEvents="none" style={[styles.pullHeader, { height: Math.max(36, pullPx) }]}>
      <Animated.View
        style={[
          styles.emblemWrap,
          {
            bottom: Math.max(8, peakLift - 4),
            opacity: emblemOpacity,
            transform: [{ scale: refreshing ? breathScale : emblemScale }]
          }
        ]}
      >
        <RyvvVelocityMark
          size={30}
          color={
            isEngaged
              ? theme.brand.velocitySky
              : isDark
                ? "#FFFFFF"
                : theme.brand.primary
          }
        />
      </Animated.View>

      <Svg width={screenWidth} height={Math.max(36, pullPx)} style={styles.horizonSvg}>
        <Defs>
          <LinearGradient id="ryvvPullLine" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={theme.brand.velocitySky} stopOpacity="0" />
            <Stop
              offset="0.32"
              stopColor={theme.brand.velocitySky}
              stopOpacity={isEngaged ? "0.75" : "0.28"}
            />
            <Stop
              offset="0.5"
              stopColor={isEngaged ? theme.brand.velocitySky : theme.text.primary}
              stopOpacity={isEngaged ? "0.98" : "0.45"}
            />
            <Stop
              offset="0.68"
              stopColor={theme.brand.velocitySky}
              stopOpacity={isEngaged ? "0.75" : "0.28"}
            />
            <Stop offset="1" stopColor={theme.brand.velocitySky} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Path
          d={horizonPath}
          stroke="url(#ryvvPullLine)"
          strokeWidth={isEngaged ? 2.1 : 1.4}
          fill="none"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
});

/**
 * Antigravity-inspired elastic curved-horizon pull-to-refresh:
 * - Uses native react-native-gesture-handler simultaneous Pan + Native ScrollView
 *   orchestration so Android ReactScrollView never cancels pulls on tall screens.
 * - Glides content via Animated.View translateY (zero layout reflow & zero child re-renders).
 * - Uses screen absoluteY coordinates (immune to transform feedback oscillation).
 */
export function RyvvPullToRefreshScrollView({
  refreshing,
  onRefresh,
  contentContainerStyle,
  children
}: {
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const scrollOffsetY = useRef(0);
  const startedAtTopRef = useRef(false);
  const startAbsYRef = useRef(0);
  const pullingRef = useRef(false);
  const thresholdHitRef = useRef(false);
  const isRefreshingRef = useRef(refreshing);
  const localHoldRef = useRef(false);
  const hasMountedRef = useRef(false);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRefreshRef = useRef(onRefresh);

  onRefreshRef.current = onRefresh;
  isRefreshingRef.current = refreshing;

  const pullAnim = useRef(new Animated.Value(0)).current;
  const breathAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    return () => {
      if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
    };
  }, []);

  // Single-owner spring orchestration for refreshing state
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      if (!refreshing) return;
    }

    if (refreshing) {
      pullAnim.stopAnimation();
      Animated.spring(pullAnim, {
        toValue: REST_REFRESH_HEIGHT,
        tension: 120,
        friction: 15,
        useNativeDriver: false
      }).start();

      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(breathAnim, {
            toValue: 1,
            duration: 600,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true
          }),
          Animated.timing(breathAnim, {
            toValue: 0,
            duration: 600,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true
          })
        ])
      );
      loop.start();
      return () => loop.stop();
    } else if (!localHoldRef.current) {
      breathAnim.setValue(0);
      pullAnim.stopAnimation();
      Animated.spring(pullAnim, {
        toValue: 0,
        tension: 140,
        friction: 16,
        useNativeDriver: false
      }).start();
      thresholdHitRef.current = false;
    }
  }, [breathAnim, pullAnim, refreshing]);

  const { panGesture, scrollGesture } = useMemo(() => {
    const springClose = () => {
      breathAnim.setValue(0);
      pullAnim.stopAnimation();
      Animated.spring(pullAnim, {
        toValue: 0,
        tension: 145,
        friction: 16,
        useNativeDriver: false
      }).start();
      thresholdHitRef.current = false;
    };

    const nativeScroll = Gesture.Native();
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY(8)
      .failOffsetY(-8)
      .failOffsetX([-18, 18])
      .simultaneousWithExternalGesture(nativeScroll)
      .onBegin((e) => {
        if (isRefreshingRef.current || localHoldRef.current) {
          startedAtTopRef.current = false;
          return;
        }
        startedAtTopRef.current = scrollOffsetY.current <= 2;
        startAbsYRef.current = e.absoluteY;
        pullingRef.current = false;
        thresholdHitRef.current = false;
      })
      .onStart((e) => {
        if (!startedAtTopRef.current || scrollOffsetY.current > 2) {
          startedAtTopRef.current = false;
          return;
        }
        // Anchor at activation point so the curved horizon glides out from 0px smoothly
        startAbsYRef.current = e.absoluteY;
      })
      .onUpdate((e) => {
        if (isRefreshingRef.current || localHoldRef.current || !startedAtTopRef.current) {
          return;
        }
        if (scrollOffsetY.current > 2) {
          startedAtTopRef.current = false;
          if (pullingRef.current) {
            pullingRef.current = false;
            thresholdHitRef.current = false;
            pullAnim.setValue(0);
          }
          return;
        }

        const dy = e.absoluteY - startAbsYRef.current;
        if (dy <= 0) {
          if (pullingRef.current) {
            pullAnim.setValue(0);
            thresholdHitRef.current = false;
          }
          return;
        }

        pullingRef.current = true;
        const damped = Math.min(MAX_PULL, Math.pow(dy, 0.85) * 1.65);
        pullAnim.setValue(damped);

        if (damped >= TRIGGER_THRESHOLD && !thresholdHitRef.current) {
          thresholdHitRef.current = true;
          if (Platform.OS !== "web") {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
          }
        } else if (damped < TRIGGER_THRESHOLD && thresholdHitRef.current) {
          thresholdHitRef.current = false;
        }
      })
      .onFinalize(() => {
        const wasPulling = pullingRef.current;
        const hitThreshold = thresholdHitRef.current;
        startedAtTopRef.current = false;
        pullingRef.current = false;

        if (!wasPulling) return;

        if (hitThreshold) {
          localHoldRef.current = true;
          pullAnim.stopAnimation();
          Animated.spring(pullAnim, {
            toValue: REST_REFRESH_HEIGHT,
            tension: 120,
            friction: 15,
            useNativeDriver: false
          }).start();

          const startedAt = Date.now();
          void Promise.resolve(onRefreshRef.current()).finally(() => {
            const elapsed = Date.now() - startedAt;
            const remain = Math.max(0, MIN_REFRESH_DWELL_MS - elapsed);
            if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = setTimeout(() => {
              localHoldRef.current = false;
              if (!isRefreshingRef.current) {
                springClose();
              }
            }, remain);
          });
        } else {
          springClose();
        }
      });

    nativeScroll.simultaneousWithExternalGesture(pan);
    return { panGesture: pan, scrollGesture: nativeScroll };
  }, [breathAnim, pullAnim]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetY.current = event.nativeEvent.contentOffset.y;
  };

  return (
    <GestureDetector gesture={panGesture}>
      <View style={styles.root}>
        {/* Behind/Above: Isolated Curved-Horizon Header (zero child re-renders) */}
        <RyvvPullHorizonHeader
          pullAnim={pullAnim}
          breathAnim={breathAnim}
          refreshing={refreshing}
        />

        {/* Foreground: Smoothly translated ScrollView (zero layout reflow) */}
        <Animated.View style={[styles.scrollStage, { transform: [{ translateY: pullAnim }] }]}>
          <GestureDetector gesture={scrollGesture}>
            <ScrollView
              onScroll={handleScroll}
              scrollEventThrottle={16}
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={contentContainerStyle}
            >
              {children}
            </ScrollView>
          </GestureDetector>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden"
  },
  pullHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden"
  },
  scrollStage: {
    flex: 1
  },
  emblemWrap: {
    position: "absolute",
    zIndex: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  horizonSvg: {
    position: "absolute",
    bottom: 0
  }
});
