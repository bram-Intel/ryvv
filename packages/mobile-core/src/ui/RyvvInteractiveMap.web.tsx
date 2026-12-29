import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { ChevronRight, Navigation } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";
import type { RyvvInteractiveMapProps } from "./RyvvInteractiveMap";

/**
 * High-craft Expo Web map surface (native iOS & Android automatically load RyvvInteractiveMap.tsx
 * backed by real react-native-maps street tiles).
 */
export function RyvvInteractiveMap({
  pickup,
  dropoff,
  driverCoords,
  riderLiveCoords,
  walkingDistanceMeters,
  showPickupCallout = true,
  compactPreview = false,
  onPressPickupCallout,
  onPressRecenter,
  topLeftSlot,
  rightFloatingSlot,
  height = "full",
  bottomOverlayInset = 0
}: RyvvInteractiveMapProps) {
  const { theme, isDark } = useRyvvTheme();
  const bg = isDark ? "#0D1526" : "#E9F1FD";
  const road = isDark ? "#1C2942" : "#FFFFFF";
  const block = isDark ? "#131F36" : "#DCE8FA";

  return (
    <View style={[styles.wrap, { backgroundColor: bg }, height === "full" ? styles.full : { height }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 320"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        {/* Urban city blocks */}
        <Rect x="18" y="24" width="84" height="58" rx="8" fill={block} />
        <Rect x="128" y="18" width="96" height="62" rx="8" fill={block} />
        <Rect x="250" y="22" width="124" height="60" rx="8" fill={block} />
        <Rect x="24" y="114" width="92" height="72" rx="8" fill={block} />
        <Rect x="148" y="122" width="102" height="68" rx="8" fill={block} />
        <Rect x="278" y="110" width="98" height="80" rx="8" fill={block} />
        <Rect x="32" y="216" width="110" height="72" rx="8" fill={block} />
        <Rect x="176" y="222" width="114" height="64" rx="8" fill={block} />

        {/* Clean arterial roads */}
        <Line x1="0" y1="98" x2="400" y2="98" stroke={road} strokeWidth="10" />
        <Line x1="0" y1="202" x2="400" y2="202" stroke={road} strokeWidth="8" />
        <Line x1="116" y1="0" x2="116" y2="320" stroke={road} strokeWidth="9" />
        <Line x1="264" y1="0" x2="264" y2="320" stroke={road} strokeWidth="10" />
        <Path d="M 0 280 Q 190 210 400 40" stroke={road} strokeWidth="11" fill="none" />

        {/* Active route curve */}
        {dropoff ? (
          <Path
            d="M 118 200 C 165 182 210 135 266 100"
            stroke={theme.brand.primary}
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />
        ) : null}

        {/* Pickup radar pulse & pin */}
        <Circle cx="118" cy="200" r="26" fill={theme.brand.primary} fillOpacity="0.14" />
        <Circle cx="118" cy="200" r="8" fill={theme.brand.primary} stroke="#FFFFFF" strokeWidth="3" />

        {/* Dropoff pin */}
        {dropoff ? (
          <Rect x="259" y="93" width="14" height="14" rx="4" fill={theme.text.primary} stroke="#FFFFFF" strokeWidth="2.5" />
        ) : null}

        {/* Live driver beacon */}
        {driverCoords ? (
          <Circle cx="186" cy="158" r="8" fill={theme.brand.velocitySky} stroke="#FFFFFF" strokeWidth="3" />
        ) : null}

        {/* Live shared rider beacon */}
        {riderLiveCoords ? (
          <Circle cx="102" cy="214" r="7" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2.5" />
        ) : null}
      </Svg>

      {!compactPreview && topLeftSlot ? <View style={styles.topLeft}>{topLeftSlot}</View> : null}

      {!compactPreview && showPickupCallout ? (
        <View pointerEvents="box-none" style={styles.calloutCenter}>
          <Pressable
            onPress={onPressPickupCallout}
            style={[
              styles.calloutPill,
              {
                backgroundColor: isDark ? "rgba(10, 18, 36, 0.94)" : "rgba(255, 255, 255, 0.96)",
                borderColor: theme.border.subtle
              }
            ]}
          >
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.calloutLabel, { color: theme.text.muted }]}>Pickup point</Text>
              <Text style={[styles.calloutValue, { color: theme.text.primary }]} numberOfLines={1}>
                {pickup.name}
              </Text>
            </View>
            <ChevronRight size={16} color={theme.text.secondary} />
          </Pressable>
        </View>
      ) : null}

      {!compactPreview && typeof walkingDistanceMeters === "number" && walkingDistanceMeters >= 35 ? (
        <View
          pointerEvents="none"
          style={[styles.walkBadgeWrap, { top: showPickupCallout ? 72 : 16 }]}
        >
          <View
            style={[
              styles.walkBadge,
              {
                backgroundColor: isDark ? "rgba(10, 18, 36, 0.94)" : "rgba(255, 255, 255, 0.96)",
                borderColor: theme.border.brand
              }
            ]}
          >
            <Text style={[styles.walkText, { color: theme.text.primary }]}>
              {walkingDistanceMeters >= 1000
                ? `${(walkingDistanceMeters / 1000).toFixed(1)} km to pickup`
                : `${Math.round(walkingDistanceMeters)} m to pickup`}
            </Text>
          </View>
        </View>
      ) : null}

      {!compactPreview ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.rightControlsCol,
            { bottom: Math.max(20, bottomOverlayInset + 16) }
          ]}
        >
          {rightFloatingSlot}
          <Pressable
            onPress={onPressRecenter}
            accessibilityRole="button"
            accessibilityLabel="Center map on pickup location"
            style={[
              styles.recenterFabInline,
              {
                backgroundColor: isDark ? "rgba(16, 27, 51, 0.95)" : "#FFFFFF",
                borderColor: theme.border.subtle
              }
            ]}
          >
            <Navigation size={18} color={theme.brand.primary} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", overflow: "hidden", position: "relative" },
  full: { flex: 1 },
  topLeft: { position: "absolute", top: 14, left: 16, zIndex: 10 },
  calloutCenter: {
    position: "absolute",
    top: 16,
    left: 72,
    right: 16,
    alignItems: "center",
    zIndex: 9
  },
  calloutPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: 260,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  calloutLabel: { fontSize: 11, fontWeight: "600" },
  calloutValue: { fontSize: 13, fontWeight: "800", marginTop: 1 },
  walkBadgeWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 9
  },
  walkBadge: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  walkText: { fontSize: 12, fontWeight: "800" },
  rightControlsCol: {
    position: "absolute",
    right: 16,
    alignItems: "flex-end",
    gap: 10,
    zIndex: 12
  },
  recenterFabInline: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  }
});
