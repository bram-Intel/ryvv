import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

export interface RyvvIconProps {
  size?: number;
  color?: string;
  accentColor?: string;
  filled?: boolean;
}

/**
 * Sculpted squircle icon container — signature RYVV UI atom for Account, Settings & Safety tiles.
 */
export function RyvvIconBadge({
  children,
  tone = "brand",
  size = 38
}: {
  children: React.ReactNode;
  tone?: "brand" | "neutral" | "success" | "danger";
  size?: number;
}) {
  const { theme } = useRyvvTheme();
  const bg =
    tone === "brand"
      ? theme.bg.subtleTint
      : tone === "success"
        ? theme.semantic.successBg
        : tone === "danger"
          ? theme.semantic.dangerBg
          : theme.bg.canvas;
  const borderColor =
    tone === "brand"
      ? theme.border.brand
      : tone === "success"
        ? theme.semantic.successBorder
        : tone === "danger"
          ? theme.semantic.dangerBorder
          : theme.border.subtle;

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.32),
          backgroundColor: bg,
          borderColor
        }
      ]}
    >
      {children}
    </View>
  );
}

/** Sculpted Home Tab Icon with Velocity Roof Arc */
export function RyvvHomeIcon({ size = 22, color = "#0B4FD9", filled = false }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 10.6L12 4.5L19.5 10.6V18.5C19.5 19.6 18.6 20.5 17.5 20.5H6.5C5.4 20.5 4.5 19.6 4.5 18.5V10.6Z"
        fill={color}
        fillOpacity={filled ? 0.22 : 0.08}
        stroke={color}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <Path
        d="M9.5 20.5V14.5C9.5 13.7 10.2 13 11 13H13C13.8 13 14.5 13.7 14.5 14.5V20.5"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Circle cx="12" cy="9.2" r="1.4" fill={color} />
    </Svg>
  );
}

/** Sculpted Route Activity Ticket Icon */
export function RyvvActivityIcon({ size = 22, color = "#0B4FD9", filled = false }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="4"
        y="3.5"
        width="16"
        height="17"
        rx="4"
        fill={color}
        fillOpacity={filled ? 0.22 : 0.08}
        stroke={color}
        strokeWidth="1.9"
      />
      <Circle cx="8.5" cy="9" r="1.5" fill={color} />
      <Path d="M8.5 11.5V14.5" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeDasharray="1.5 2" />
      <Rect x="7.2" y="15.2" width="2.6" height="2.6" rx="0.8" fill={color} />
      <Path d="M12.5 9H16.5M12.5 16.5H15.5" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </Svg>
  );
}

/** Sculpted Account Identity Badge Icon */
export function RyvvAccountIcon({ size = 22, color = "#0B4FD9", filled = false }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="8.5"
        r="3.8"
        fill={color}
        fillOpacity={filled ? 0.28 : 0.1}
        stroke={color}
        strokeWidth="1.9"
      />
      <Path
        d="M5 19.5C5.8 15.9 8.6 14 12 14C15.4 14 18.2 15.9 19 19.5"
        fill={color}
        fillOpacity={filled ? 0.2 : 0.06}
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Signature RYVV Safety Crest Shield */
export function RyvvShieldIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L19.5 6V11.8C19.5 16.4 16.3 19.8 12 21.3C7.7 19.8 4.5 16.4 4.5 11.8V6L12 3Z"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <Path
        d="M9.2 12.2L11.2 14.2L15.2 9.8"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Live Route Radar Broadcast Icon (for Share Live Route) */
export function RyvvRadarShareIcon({ size = 20, color = "#10B981" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" fill={color} fillOpacity={0.14} />
      <Path
        d="M7.5 16.5C5.6 14.6 5.6 11.4 7.5 9.5M16.5 9.5C18.4 11.4 18.4 14.6 16.5 16.5"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <Circle cx="12" cy="13" r="2.6" fill={color} />
      <Path d="M12 4.5V8M12 4.5L9.8 6.7M12 4.5L14.2 6.7" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Profound Triple-Ring Emergency SOS Distress Beacon */
export function RyvvSosBeaconIcon({ size = 22, color = "#FFFFFF" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9.5" stroke={color} strokeOpacity={0.35} strokeWidth="1.5" />
      <Circle cx="12" cy="12" r="6.2" fill={color} fillOpacity={0.22} stroke={color} strokeWidth="1.8" />
      <Path d="M12 8.7V12.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Circle cx="12" cy="15.3" r="1.15" fill={color} />
    </Svg>
  );
}

/** Layered Banknote Cash Icon */
export function RyvvCashIcon({ size = 18, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3"
        y="6.5"
        width="18"
        height="11"
        rx="3"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="1.8"
      />
      <Circle cx="12" cy="12" r="2.5" stroke={color} strokeWidth="1.8" />
      <Circle cx="6.5" cy="12" r="1" fill={color} />
      <Circle cx="17.5" cy="12" r="1" fill={color} />
    </Svg>
  );
}

/** Contactless Digital Payment Card Wave Icon (Paystack) */
export function RyvvCardWaveIcon({ size = 18, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3"
        y="5.5"
        width="18"
        height="13"
        rx="3.2"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="1.8"
      />
      <Path d="M3 10H21" stroke={color} strokeWidth="1.8" />
      <Rect x="6" y="13.2" width="4.5" height="2.2" rx="0.8" fill={color} />
      <Path d="M16 14.5C16.8 13.7 17.8 13.7 18.5 14.5" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </Svg>
  );
}

/** Sculpted Location Bookmark Pin */
export function RyvvPinIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21C12 21 18.5 15.2 18.5 10.2C18.5 6.5 15.6 3.5 12 3.5C8.4 3.5 5.5 6.5 5.5 10.2C5.5 15.2 12 21 12 21Z"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="10" r="2.4" fill={color} />
    </Svg>
  );
}

/** Sculpted Support Headset / Chat Pulse Icon */
export function RyvvSupportIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 11.5C5 7.4 8.1 4.5 12 4.5C15.9 4.5 19 7.4 19 11.5C19 15.6 15.9 18.5 12 18.5H7.2L4.5 20.5L5.3 16.7C5.1 15.1 5 13.4 5 11.5Z"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <Circle cx="9.2" cy="11.5" r="1.1" fill={color} />
      <Circle cx="12" cy="11.5" r="1.1" fill={color} />
      <Circle cx="14.8" cy="11.5" r="1.1" fill={color} />
    </Svg>
  );
}

/** Precision Sliders Settings Icon */
export function RyvvSettingsIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4.5 7.5H19.5M4.5 16.5H19.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <Circle cx="9.5" cy="7.5" r="2.7" fill={color} fillOpacity={0.22} stroke={color} strokeWidth="1.8" />
      <Circle cx="15" cy="16.5" r="2.7" fill={color} fillOpacity={0.22} stroke={color} strokeWidth="1.8" />
    </Svg>
  );
}

/** Sculpted Driver Steering Wheel Icon */
export function RyvvSteeringIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="8.5" fill={color} fillOpacity={0.14} stroke={color} strokeWidth="1.9" />
      <Circle cx="12" cy="12" r="2.2" fill={color} />
      <Path d="M4.2 10.8H9.8M14.2 10.8H19.8M12 14.2V20.2" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </Svg>
  );
}

/** Theme Contrast Half-Orb Icon */
export function RyvvThemeIcon({ size = 20, color = "#0B4FD9" }: RyvvIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="8" fill={color} fillOpacity={0.14} stroke={color} strokeWidth="1.8" />
      <Path d="M12 4A8 8 0 0 1 12 20V4Z" fill={color} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  }
});

export { RYVV_RADII };
