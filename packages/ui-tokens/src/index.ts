/**
 * RYVV Brand Design Tokens (Platform-agnostic: Web CSS + React Native / Expo).
 * Seeded from initial RYVV visual direction — easily swappable after our brand session.
 * All foreground/background pairs target WCAG 2.1 AA (>= 4.5:1 text contrast).
 */

export const RYVV_COLORS = {
  brand: {
    primary: "#0B4FD9", // Deep RYVV Royal Blue (WCAG AA compliant with white text)
    primaryHover: "#093FB0",
    accent: "#1C8CFF", // Velocity Sky Blue
    navy: "#071B44", // High-contrast headline navy
    tint: "#EBF3FF" // Soft surface highlight
  },
  neutral: {
    white: "#FFFFFF",
    surface: "#F7FAFF",
    border: "#DCE6F5",
    muted: "#52637A",
    ink: "#0F172A"
  },
  semantic: {
    success: "#0F8A4B",
    warning: "#B86E00",
    danger: "#C81E1E", // SOS / cancellation alert
    info: "#0B4FD9"
  }
} as const;

export const RYVV_SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48
} as const;

export const RYVV_RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 9999
} as const;

export const RYVV_TOUCH_TARGETS = {
  minPx: 44 // WCAG / Apple HIG / Material minimum tap target
} as const;
