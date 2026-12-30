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

const TRIGGER_THRESHOLD = 58;
const MAX_PULL = 108;
const REST_REFRESH_HEIGHT = 62;
const MIN_REFRESH_DWELL_MS = 460;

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
 * - Keeps ScrollView 100% stationary so Android never inverts touch coordinates or scrolls mid-pull.
 * - Translates inner content stage via Animated.View (zero layout reflow & zero child re-renders).
 * - Uses asymptotic rubber-band resistance (slope < 0.65) and wide thumb-arc tolerance.
 * - Seamlessly locks ScrollView at y=0 while pulling and transitions smoothly if started near top.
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
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetY = useRef(0);
  const canPullRef = useRef(false);
  const prevAbsYRef = useRef(0);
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
      pullAnim.stopAnimation();
      breathAnim.stopAnimation();
    };
  }, [breathAnim, pullAnim]);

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

    const pinTop = () => {
      if (scrollOffsetY.current > 0) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: false });
        scrollOffsetY.current = 0;
      }
    };

    const nativeScroll = Gesture.Native().shouldCancelWhenOutside(false);
    const pan = Gesture.Pan()
      .runOnJS(true)
      .shouldCancelWhenOutside(false)
      .activeOffsetY(6)
      .failOffsetY(-16)
      .failOffsetX([-90, 90])
      .simultaneousWithExternalGesture(nativeScroll)
      .onBegin((e) => {
        if (isRefreshingRef.current || localHoldRef.current) {
          canPullRef.current = false;
          return;
        }
        // Allow smooth pull-to-refresh if starting at or very near the top of the page
        canPullRef.current = scrollOffsetY.current <= 28;
        prevAbsYRef.current = e.absoluteY;
        startAbsYRef.current = e.absoluteY;
        pullingRef.current = false;
        thresholdHitRef.current = false;
      })
      .onStart((e) => {
        if (!canPullRef.current) return;
        prevAbsYRef.current = e.absoluteY;
        if (scrollOffsetY.current <= 2) {
          pullingRef.current = true;
          startAbsYRef.current = e.absoluteY;
          pinTop();
        }
      })
      .onUpdate((e) => {
        if (isRefreshingRef.current || localHoldRef.current || !canPullRef.current) {
          return;
        }

        const stepY = e.absoluteY - prevAbsYRef.current;
        prevAbsYRef.current = e.absoluteY;

        if (!pullingRef.current) {
          // Seamless continuous transition once ScrollView finishes the last few pixels to y=0
          if (scrollOffsetY.current <= 2 && stepY > 0) {
            pullingRef.current = true;
            startAbsYRef.current = e.absoluteY;
            pinTop();
          }
          return;
        }

        const dy = e.absoluteY - startAbsYRef.current;
        if (dy <= 0) {
          pullAnim.setValue(0);
          thresholdHitRef.current = false;
          if (dy < -12) {
            // User reversed clearly upward to scroll down instead
            pullingRef.current = false;
            canPullRef.current = false;
          }
          return;
        }

        pinTop();

        // True elastic rubber-band resistance (asymptotic to MAX_PULL, initial slope ~0.64)
        const damped = MAX_PULL * (1 - Math.exp(-dy / 165));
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
        canPullRef.current = false;
        pullingRef.current = false;

        if (!wasPulling) return;

        // Guarantee zero post-pull scroll drift on lift-off
        scrollViewRef.current?.scrollTo({ y: 0, animated: false });
        scrollOffsetY.current = 0;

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
    const y = Math.max(0, event.nativeEvent.contentOffset.y);
    if (pullingRef.current && y > 0) {
      // Lock scroll position cleanly at 0 during active pull-to-refresh (zero hard snap!)
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      scrollOffsetY.current = 0;
      return;
    }
    scrollOffsetY.current = y;
  };

  return (
    <GestureDetector gesture={panGesture}>
      <View style={styles.root}>
        {/* Top Overlay: Isolated Curved-Horizon Header (zero child re-renders) */}
        <RyvvPullHorizonHeader
          pullAnim={pullAnim}
          breathAnim={breathAnim}
          refreshing={refreshing}
        />

        {/* Stationary ScrollView: never shifts frame or inverts Android touch Y */}
        <GestureDetector gesture={scrollGesture}>
          <ScrollView
            ref={scrollViewRef}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            bounces={false}
            overScrollMode="never"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollOuter}
          >
            <Animated.View
              style={[
                styles.innerStage,
                contentContainerStyle,
                { transform: [{ translateY: pullAnim }] }
              ]}
            >
              {children}
            </Animated.View>
          </ScrollView>
        </GestureDetector>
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
    zIndex: 10,
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden"
  },
  scrollOuter: {
    flexGrow: 1
  },
  innerStage: {
    flexGrow: 1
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
