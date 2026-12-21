import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { RYVV_DARK_THEME, RYVV_LIGHT_THEME, type RyvvThemePalette } from "@ryvv/ui-tokens";
import { getPrefItem, setPrefItem } from "../storage/secure-storage";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  theme: RyvvThemePalette;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const RyvvThemeContext = createContext<ThemeContextValue | null>(null);

export function RyvvThemeProvider({
  children,
  defaultMode,
  storageKey = "ryvv_theme_mode"
}: {
  children: React.ReactNode;
  defaultMode?: ThemeMode;
  storageKey?: string;
}) {
  const systemScheme = useColorScheme();
  const initialMode: ThemeMode = defaultMode ?? (systemScheme === "dark" ? "dark" : "light");
  const [mode, setModeState] = useState<ThemeMode>(initialMode);

  useEffect(() => {
    let active = true;
    void getPrefItem(storageKey).then((saved) => {
      if (active && (saved === "light" || saved === "dark")) {
        setModeState(saved);
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setModeState(next);
      void setPrefItem(storageKey, next);
    },
    [storageKey]
  );

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      void setPrefItem(storageKey, next);
      return next;
    });
  }, [storageKey]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === "dark",
      theme: mode === "dark" ? RYVV_DARK_THEME : RYVV_LIGHT_THEME,
      setMode,
      toggleMode
    }),
    [mode, setMode, toggleMode]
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
