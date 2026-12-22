import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { RYVV_DARK_THEME, RYVV_LIGHT_THEME, type RyvvThemePalette } from "@ryvv/ui-tokens";
import { getPrefItem, setPrefItem } from "../storage/secure-storage";

export type ThemeMode = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  preference: ThemePreference;
  isDark: boolean;
  theme: RyvvThemePalette;
  setMode: (mode: ThemeMode) => void;
  setPreference: (pref: ThemePreference) => void;
  toggleMode: () => void;
}

const RyvvThemeContext = createContext<ThemeContextValue | null>(null);

export function RyvvThemeProvider({
  children,
  defaultMode,
  storageKey = "ryvv_theme_mode"
}: {
  children: React.ReactNode;
  defaultMode?: ThemePreference;
  storageKey?: string;
}) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(defaultMode ?? "system");

  useEffect(() => {
    let active = true;
    void getPrefItem(storageKey).then((saved) => {
      if (active && (saved === "system" || saved === "light" || saved === "dark")) {
        setPreferenceState(saved);
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey]);

  const mode: ThemeMode =
    preference === "system" ? (systemScheme === "dark" ? "dark" : "light") : preference;

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setPreferenceState(next);
      void setPrefItem(storageKey, next);
    },
    [storageKey]
  );

  const setMode = useCallback(
    (next: ThemeMode) => {
      setPreference(next);
    },
    [setPreference]
  );

  const toggleMode = useCallback(() => {
    setPreference(mode === "dark" ? "light" : "dark");
  }, [mode, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      preference,
      isDark: mode === "dark",
      theme: mode === "dark" ? RYVV_DARK_THEME : RYVV_LIGHT_THEME,
      setMode,
      setPreference,
      toggleMode
    }),
    [mode, preference, setMode, setPreference, toggleMode]
  );

  return <RyvvThemeContext.Provider value={value}>{children}</RyvvThemeContext.Provider>;
}

export function useRyvvTheme(): ThemeContextValue {
  const ctx = useContext(RyvvThemeContext);
  if (!ctx) {
    throw new Error("useRyvvTheme must be used inside <RyvvThemeProvider>");
  }
  return ctx;
}
