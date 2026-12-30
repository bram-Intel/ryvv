import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle
} from "react-native";
import * as Haptics from "expo-haptics";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvVelocityMark } from "./RyvvIcons";

const TRIGGER_THRESHOLD = 68;
const MAX_PULL = 112;
const REST_REFRESH_HEIGHT = 64;

/**
 * Antigravity-inspired elastic curved-horizon pull-to-refresh:
 * Dragging downward from the top bends a glowing horizon line upward while the
 * RYVV Velocity crest rises smoothly out of the peak with a crisp haptic click at threshold.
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
  const { theme, isDark } = useRyvvTheme();
  const [pullPx, setPullPx] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [thresholdHit, setThresholdHit] = useState(false);

  const scrollOffsetY = useRef(0);
  const pullAnim = useRef(new Animated.Value(0)).current;
  const breathAnim = useRef(new Animated.Value(0)).current;
  const thresholdHitRef = useRef(false);
  const isRefreshingRef = useRef(refreshing);
  const hasMountedRef = useRef(false);
  const localHoldRef = useRef(false);
  const lastRoundedPxRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  isRefreshingRef.current = refreshing;

  // Sync integer-quantized pullPx for the dynamic elastic SVG curve path (avoids sub-pixel re-render churn)
  useEffect(() => {
    const id = pullAnim.addListener(({ value }) => {
      const rounded = value < 0.75 ? 0 : Math.round(value);
      if (rounded !== lastRoundedPxRef.current) {
        lastRoundedPxRef.current = rounded;
        setPullPx(rounded);
      }
    });
    return () => pullAnim.removeListener(id);
  }, [pullAnim]);

  // Single-owner spring orchestration: never collides on fast 10ms LAN refreshes or initial mount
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
            duration: 620,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true
          }),
          Animated.timing(breathAnim, {
            toValue: 0,
            duration: 620,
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
      setThresholdHit(false);
    }
  }, [breathAnim, pullAnim, refreshing]);

  const shouldCapturePull = (dy: number, dx: number) => {
    if (isRefreshingRef.current) return false;
    return (
      scrollOffsetY.current <= 2 &&
      dy > 6 &&
      Math.abs(dy) > Math.abs(dx) * 1.15
    );
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_evt, gesture) =>
        shouldCapturePull(gesture.dy, gesture.dx),
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        shouldCapturePull(gesture.dy, gesture.dx),
      onPanResponderGrant: () => {
        setIsPulling(true);
      },
      // Prevent Android's child ScrollView from stealing our pull-down gesture mid-drag!
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gesture) => {
        if (gesture.dy <= 0) {
          pullAnim.setValue(0);
          return;
        }
        // Smooth elastic rubber-band resistance
        const damped = Math.min(MAX_PULL, Math.pow(gesture.dy, 0.86) * 1.45);
        pullAnim.setValue(damped);

        if (damped >= TRIGGER_THRESHOLD && !thresholdHitRef.current) {
          thresholdHitRef.current = true;
          setThresholdHit(true);
          if (Platform.OS !== "web") {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
          }
        } else if (damped < TRIGGER_THRESHOLD && thresholdHitRef.current) {
          thresholdHitRef.current = false;
          setThresholdHit(false);
        }
      },
      onPanResponderRelease: () => {
        setIsPulling(false);
        if (thresholdHitRef.current) {
          localHoldRef.current = true;
          pullAnim.stopAnimation();
          Animated.spring(pullAnim, {
            toValue: REST_REFRESH_HEIGHT,
            tension: 120,
            friction: 15,
            useNativeDriver: false
          }).start();

          // Guarantee a calm >=420ms dwell so fast 10ms LAN responses never snap-glitch the top header
          const startedAt = Date.now();
          void Promise.resolve(onRefreshRef.current()).finally(() => {
            const elapsed = Date.now() - startedAt;
            const remain = Math.max(0, 420 - elapsed);
            setTimeout(() => {
              localHoldRef.current = false;
              if (!isRefreshingRef.current) {
                breathAnim.setValue(0);
                pullAnim.stopAnimation();
                Animated.spring(pullAnim, {
                  toValue: 0,
                  tension: 140,
                  friction: 16,
                  useNativeDriver: false
                }).start();
                thresholdHitRef.current = false;
                setThresholdHit(false);
              }
            }, remain);
          });
        } else {
          pullAnim.stopAnimation();
          Animated.spring(pullAnim, {
            toValue: 0,
            tension: 150,
            friction: 16,
            useNativeDriver: false
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        setIsPulling(false);
        if (!isRefreshingRef.current) {
          pullAnim.stopAnimation();
          Animated.spring(pullAnim, {
            toValue: 0,
            tension: 150,
            friction: 16,
            useNativeDriver: false
          }).start();
        }
      }
    })
  ).current;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetY.current = event.nativeEvent.contentOffset.y;
  };

  const screenWidth = Math.min(540, Dimensions.get("window").width);
  const progress = Math.min(1, pullPx / TRIGGER_THRESHOLD);
  const curveBaseY = Math.max(24, pullPx - 4);
  // Antigravity-inspired smooth upward elastic peak in the center of the horizon line
  const peakLift = Math.min(28, progress * 24 + (refreshing ? 4 : 0));
  const curvePeakY = Math.max(4, curveBaseY - peakLift);
  const midX = screenWidth / 2;
  const horizonPath = `M 0 ${curveBaseY} C ${midX * 0.55} ${curveBaseY}, ${midX * 0.78} ${curvePeakY}, ${midX} ${curvePeakY} C ${midX * 1.22} ${curvePeakY}, ${midX * 1.45} ${curveBaseY}, ${screenWidth} ${curveBaseY}`;

  const breathScale = breathAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1.1]
  });

  const emblemScale = 0.55 + progress * 0.45;
  const emblemOpacity = Math.min(1, progress * 1.35);

  return (
    <View style={styles.root} {...panResponder.panHandlers}>
      {/* Elastic Curved-Horizon Pull Header */}
      {pullPx > 1 ? (
        <View
          pointerEvents="none"
          style={[
            styles.pullHeader,
            { height: pullPx }
          ]}
        >
          {/* Rising RYVV Velocity Crest */}
          <Animated.View
            style={[
              styles.emblemWrap,
              {
                bottom: Math.max(8, peakLift - 4),
                opacity: emblemOpacity,
                transform: [
                  { scale: refreshing ? breathScale : emblemScale }
                ]
              }
            ]}
          >
            <RyvvVelocityMark
              size={30}
              color={
                thresholdHit || refreshing
                  ? theme.brand.velocitySky
                  : isDark
                    ? "#FFFFFF"
                    : theme.brand.primary
              }
            />
          </Animated.View>

          {/* Elastic Luminous Horizon Curve */}
          <Svg
            width={screenWidth}
            height={Math.max(32, pullPx)}
            style={styles.horizonSvg}
          >
            <Defs>
              <LinearGradient id="ryvvPullLine" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={theme.brand.velocitySky} stopOpacity="0" />
                <Stop
                  offset="0.32"
                  stopColor={theme.brand.velocitySky}
                  stopOpacity={thresholdHit || refreshing ? "0.7" : "0.28"}
                />
                <Stop
                  offset="0.5"
                  stopColor={thresholdHit || refreshing ? theme.brand.velocitySky : theme.text.primary}
                  stopOpacity={thresholdHit || refreshing ? "0.95" : "0.45"}
                />
                <Stop
                  offset="0.68"
                  stopColor={theme.brand.velocitySky}
                  stopOpacity={thresholdHit || refreshing ? "0.7" : "0.28"}
                />
                <Stop offset="1" stopColor={theme.brand.velocitySky} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Path
              d={horizonPath}
              stroke="url(#ryvvPullLine)"
              strokeWidth={thresholdHit || refreshing ? 2 : 1.4}
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        </View>
      ) : null}

      <ScrollView
        onScroll={handleScroll}
        scrollEnabled={!isPulling}
        scrollEventThrottle={16}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={contentContainerStyle}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  pullHeader: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden"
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
