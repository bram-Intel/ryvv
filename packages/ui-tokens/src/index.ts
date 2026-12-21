/**
 * RYVV Mobility Platform — Official Brand & Design System Tokens
 * Single Source of Truth for: apps/web, apps/admin, apps/mobile-rider, apps/mobile-driver
 *
 * Brand Rules:
 * - Tagline: "Ride your visions velocity" (no possessive apostrophe)
 * - Dual Theme: Velocity Daylight (Light) & Midnight Runway (Dark)
 * - Accessibility: WCAG 2.1 AA (>= 4.5:1 text contrast, >= 11px minimum label size, >= 44px touch targets)
 * - Iconography: Crisp functional mobility icons only — ZERO sparkle/decorative cliché icons.
 */

export const RYVV_BRAND = {
  name: "RYVV",
  tagline: "Ride your visions velocity",
  heroHeadline: "Your journey, our priority.",
  heroSubline: "Faster. Safer. Further.",
  positioning: "Safer Rides. Bigger Dreams. One App.",
  launchCities: ["Lagos", "Abuja"] as const,
  modules: [
    { key: "RIDE", label: "RYVV Ride", subtitle: "Comfortable. Safe. Reliable.", live: true },
    { key: "DELIVERY", label: "RYVV Delivery", subtitle: "Your packages. Our priority.", live: false },
    { key: "FLIGHTS", label: "RYVV Flights", subtitle: "Book flights with ease.", live: false },
    { key: "LOGISTICS", label: "RYVV Logistics", subtitle: "Goods, businesses and beyond.", live: false }
  ] as const
} as const;

export interface RyvvThemePalette {
  mode: "light" | "dark";
  bg: {
    canvas: string;
    surface: string;
    surfaceElevated: string;
    subtleTint: string;
    inverse: string;
  };
  border: {
    subtle: string;
    strong: string;
    brand: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
    onBrand: string;
    brandAccent: string;
  };
  brand: {
    primary: string;
    primaryHover: string;
    velocitySky: string;
    gradientFrom: string;
    gradientTo: string;
  };
  semantic: {
    successBg: string;
    successText: string;
    successBorder: string;
    warningBg: string;
    warningText: string;
    warningBorder: string;
    dangerBg: string;
    dangerText: string;
    dangerBorder: string;
    infoBg: string;
    infoText: string;
    infoBorder: string;
  };
}

/** Velocity Daylight — Crisp editorial white with deep navy ink & electric royal accents */
export const RYVV_LIGHT_THEME: RyvvThemePalette = {
  mode: "light",
  bg: {
    canvas: "#FFFFFF",
    surface: "#F6F9FE",
    surfaceElevated: "#FFFFFF",
    subtleTint: "#EBF3FF",
    inverse: "#040814"
  },
  border: {
    subtle: "#E2EAF6",
    strong: "#C5D5EE",
    brand: "rgba(11, 79, 217, 0.25)"
  },
  text: {
    primary: "#071430", // 17.5:1 on white
    secondary: "#334155", // 10.3:1 on white
    muted: "#52637A", // 6.1:1 on white (WCAG AA+)
    onBrand: "#FFFFFF",
    brandAccent: "#0B4FD9"
  },
  brand: {
    primary: "#0B4FD9",
    primaryHover: "#083EB0",
    velocitySky: "#18A0FB",
    gradientFrom: "#0B4FD9",
    gradientTo: "#18A0FB"
  },
  semantic: {
    successBg: "#ECFDF5",
    successText: "#047857",
    successBorder: "#A7F3D0",
    warningBg: "#FFFBEB",
    warningText: "#B45309",
    warningBorder: "#FDE68A",
    dangerBg: "#FEF2F2",
    dangerText: "#B91C1C",
    dangerBorder: "#FECACA",
    infoBg: "#EFF6FF",
    infoText: "#1D4ED8",
    infoBorder: "#BFDBFE"
  }
};

/** Midnight Runway — Deep obsidian-navy calibrated for night driving & high-contrast clarity */
export const RYVV_DARK_THEME: RyvvThemePalette = {
  mode: "dark",
  bg: {
    canvas: "#040814",
    surface: "#0A1224",
    surfaceElevated: "#101B33",
    subtleTint: "rgba(24, 160, 251, 0.10)",
    inverse: "#FFFFFF"
  },
  border: {
    subtle: "rgba(148, 163, 184, 0.14)",
    strong: "rgba(148, 163, 184, 0.28)",
    brand: "rgba(24, 160, 251, 0.35)"
  },
  text: {
    primary: "#F8FAFC", // 18.8:1 on #040814
    secondary: "#CBD5E1", // 13.4:1 on #040814
    muted: "#94A3B8", // 7.3:1 on #040814 (WCAG AA+)
    onBrand: "#FFFFFF",
    brandAccent: "#38BDF8"
  },
  brand: {
    primary: "#1463FF",
    primaryHover: "#2E78FF",
    velocitySky: "#18A0FB",
    gradientFrom: "#0B4FD9",
    gradientTo: "#18A0FB"
  },
  semantic: {
    successBg: "rgba(16, 185, 129, 0.14)",
    successText: "#34D399",
    successBorder: "rgba(16, 185, 129, 0.28)",
    warningBg: "rgba(245, 158, 11, 0.14)",
    warningText: "#FBBF24",
    warningBorder: "rgba(245, 158, 11, 0.28)",
    dangerBg: "rgba(239, 68, 68, 0.16)",
    dangerText: "#F87171",
    dangerBorder: "rgba(239, 68, 68, 0.30)",
    infoBg: "rgba(24, 160, 251, 0.14)",
    infoText: "#60A5FA",
    infoBorder: "rgba(24, 160, 251, 0.28)"
  }
};

export const RYVV_THEMES = {
  light: RYVV_LIGHT_THEME,
  dark: RYVV_DARK_THEME
} as const;

/** Unified Geometry & Spacing Scale (Strictly consistent across Web, Admin & Mobile) */
export const RYVV_RADII = {
  input: 12, // Inputs, selects, secondary buttons
  card: 16, // Standard cards & list rows
  container: 24, // Outer modals, hero frames, bottom sheets
  pill: 9999 // Primary RYVV CTAs & status pills
} as const;

export const RYVV_SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48
} as const;

export const RYVV_TYPOGRAPHY = {
  displayFamily: "Plus Jakarta Sans, system-ui, -apple-system, sans-serif",
  bodyFamily: "Inter, system-ui, -apple-system, sans-serif",
  monoFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace",
  /** Minimum readable UI label size (eliminates < 10px accessibility failures) */
  minLabelPx: 11
} as const;

export const RYVV_TOUCH_TARGETS = {
  minPx: 44
} as const;

/** Backwards-compatible flat export for simple consumers */
export const RYVV_COLORS = {
  brand: {
    primary: RYVV_LIGHT_THEME.brand.primary,
    primaryHover: RYVV_LIGHT_THEME.brand.primaryHover,
    accent: RYVV_LIGHT_THEME.brand.velocitySky,
    navy: RYVV_LIGHT_THEME.text.primary,
    tint: RYVV_LIGHT_THEME.bg.subtleTint
  },
  neutral: {
    white: "#FFFFFF",
    surface: RYVV_LIGHT_THEME.bg.surface,
    border: RYVV_LIGHT_THEME.border.subtle,
    muted: RYVV_LIGHT_THEME.text.muted,
    ink: RYVV_LIGHT_THEME.text.primary
  },
  semantic: {
    success: RYVV_LIGHT_THEME.semantic.successText,
    warning: RYVV_LIGHT_THEME.semantic.warningText,
    danger: RYVV_LIGHT_THEME.semantic.dangerText,
    info: RYVV_LIGHT_THEME.brand.primary
  }
} as const;
