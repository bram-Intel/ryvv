import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RyvvAuthProvider, RyvvThemeProvider, useRyvvTheme } from "@ryvv/mobile-core";
import { useDriverPushRegistration } from "../src/notifications/usePushRegistration";
import { DRIVER_SESSION_STORAGE_KEY } from "../src/tasks/background-location";

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
const isNativeBuild =
  Platform.OS !== "web" && Constants.executionEnvironment !== "storeClient";

if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: __DEV__ ? "development" : "production",
    tracesSampleRate: __DEV__ ? 1.0 : 0.1,
    enableLogs: true,
    sendDefaultPii: false,
    ...(isNativeBuild
      ? {
          replaysSessionSampleRate: 0.1,
          replaysOnErrorSampleRate: 1.0,
          integrations: [Sentry.mobileReplayIntegration()]
        }
      : {})
  });
}

function DriverNavigator() {
  const { isDark, theme } = useRyvvTheme();
  useDriverPushRegistration();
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

function DriverRootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Midnight Runway dark mode default for low-glare night driving */}
        <RyvvThemeProvider defaultMode="dark" storageKey="ryvv_driver_theme">
          <RyvvAuthProvider storageKey={DRIVER_SESSION_STORAGE_KEY}>
            <DriverNavigator />
          </RyvvAuthProvider>
        </RyvvThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(DriverRootLayout);
