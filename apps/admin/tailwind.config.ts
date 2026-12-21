import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--ryvv-bg-canvas)",
        surface: "var(--ryvv-bg-surface)",
        elevated: "var(--ryvv-bg-elevated)",
        tint: "var(--ryvv-bg-subtle-tint)",
        ink: {
          primary: "var(--ryvv-text-primary)",
          secondary: "var(--ryvv-text-secondary)",
          muted: "var(--ryvv-text-muted)",
          accent: "var(--ryvv-text-brand-accent)"
        },
        line: {
          subtle: "var(--ryvv-border-subtle)",
          strong: "var(--ryvv-border-strong)",
          brand: "var(--ryvv-border-brand)"
        },
        brand: {
          primary: "var(--ryvv-brand-primary)",
          hover: "var(--ryvv-brand-primary-hover)",
          sky: "var(--ryvv-brand-sky)"
        }
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"]
      },
      borderRadius: {
        input: "12px",
        card: "16px",
        container: "24px"
      }
    }
  },
  plugins: []
};

export default config;
