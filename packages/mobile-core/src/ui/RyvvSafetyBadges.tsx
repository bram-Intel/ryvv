import Svg, { Circle, Path, Polygon, Rect } from "react-native-svg";

const ELECTRIC = "#0B4FD9";
const SKY = "#38BDF8";
const INK = "#071430";

/** Editorial tilted electric-blue safety emblems (zero sparkles, crisp RYVV geometry) */
export function SafetyShieldBadge({ size = 58 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Polygon points="10,14 54,8 58,52 14,58" fill={SKY} fillOpacity="0.28" />
      <Polygon points="6,20 50,12 56,50 12,56" fill={ELECTRIC} fillOpacity="0.22" />
      <Path
        d="M32 10 L50 17 V32 C50 44 42 52 32 56 C22 52 14 44 14 32 V17 L32 10 Z"
        fill={ELECTRIC}
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <Path
        d="M24 32 L30 38 L41 26"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

export function DriverVerifyBadge({ size = 58 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Polygon points="8,16 56,10 58,52 10,56" fill={SKY} fillOpacity="0.28" />
      <Rect
        x="10"
        y="16"
        width="44"
        height="30"
        rx="6"
        fill="#FFFFFF"
        stroke={INK}
        strokeWidth="2.5"
      />
      <Circle cx="23" cy="29" r="5" fill={ELECTRIC} />
      <Path d="M16 40 C17 36 29 36 30 40" fill={ELECTRIC} />
      <Rect x="34" y="24" width="14" height="3.5" rx="1.75" fill={INK} />
      <Rect x="34" y="31" width="10" height="3.5" rx="1.75" fill={SKY} />
      <Circle cx="48" cy="44" r="8" fill={ELECTRIC} stroke="#FFFFFF" strokeWidth="2" />
      <Path
        d="M44.5 44 L47 46.5 L51.5 41.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

export function PrivacyPinBadge({ size = 58 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Polygon points="12,10 56,16 50,56 8,50" fill={SKY} fillOpacity="0.28" />
      <Circle cx="32" cy="32" r="20" fill="#FFFFFF" stroke={INK} strokeWidth="2.5" />
      <Rect x="22" y="28" width="20" height="15" rx="4" fill={ELECTRIC} />
      <Path
        d="M26 28 V23 C26 19.5 38 19.5 38 23 V28"
        stroke={INK}
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <Circle cx="32" cy="35" r="2.5" fill="#FFFFFF" />
    </Svg>
  );
}

export function LiveShareBadge({ size = 58 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Polygon points="8,14 54,10 58,50 12,56" fill={SKY} fillOpacity="0.28" />
      <Circle cx="32" cy="32" r="20" fill={ELECTRIC} fillOpacity="0.14" />
      <Path
        d="M32 14 C23.5 14 17 20.5 17 29 C17 39 32 52 32 52 C32 52 47 39 47 29 C47 20.5 40.5 14 32 14 Z"
        fill={ELECTRIC}
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <Circle cx="32" cy="28" r="6" fill="#FFFFFF" />
    </Svg>
  );
}

export function AccidentGuideBadge({ size = 58 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Polygon points="10,16 54,10 56,54 8,52" fill={SKY} fillOpacity="0.28" />
      <Path
        d="M32 12 L54 50 H10 L32 12 Z"
        fill="#FFFFFF"
        stroke={INK}
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <Rect x="30" y="25" width="4" height="12" rx="2" fill={ELECTRIC} />
      <Circle cx="32" cy="43" r="2.5" fill={ELECTRIC} />
    </Svg>
  );
}
