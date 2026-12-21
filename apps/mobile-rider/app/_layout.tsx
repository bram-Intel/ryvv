import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RyvvAuthProvider, RyvvThemeProvider, useRyvvTheme } from "@ryvv/mobile-core";

function RiderNavigator() {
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

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RyvvThemeProvider defaultMode="light" storageKey="ryvv_rider_theme">
        <RyvvAuthProvider storageKey="ryvv_rider_session_v1">
          <RiderNavigator />
        </RyvvAuthProvider>
      </RyvvThemeProvider>
    </SafeAreaProvider>
  );
}
