import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RyvvAuthProvider, RyvvThemeProvider, useRyvvTheme } from "@ryvv/mobile-core";
import { DRIVER_SESSION_STORAGE_KEY } from "../src/tasks/background-location";

function DriverNavigator() {
  const { isDark, theme } = useRyvvTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.bg.canvas }
        }}
      />
    </>
  );
}

export default function DriverRootLayout() {
  return (
    <SafeAreaProvider>
      {/* Midnight Runway dark mode default for low-glare night driving */}
      <RyvvThemeProvider defaultMode="dark" storageKey="ryvv_driver_theme">
        <RyvvAuthProvider storageKey={DRIVER_SESSION_STORAGE_KEY}>
          <DriverNavigator />
        </RyvvAuthProvider>
      </RyvvThemeProvider>
    </SafeAreaProvider>
  );
}
