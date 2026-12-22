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
          animation: "slide_from_right",
          contentStyle: { backgroundColor: theme.bg.canvas }
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RyvvThemeProvider defaultMode="system" storageKey="ryvv_rider_theme">
        <RyvvAuthProvider storageKey="ryvv_rider_session_v1">
          <RiderNavigator />
        </RyvvAuthProvider>
      </RyvvThemeProvider>
    </SafeAreaProvider>
  );
}
