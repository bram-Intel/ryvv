import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RyvvAuthProvider, RyvvThemeProvider, useRyvvTheme } from "@ryvv/mobile-core";
import { useRiderPushRegistration } from "../src/notifications/usePushRegistration";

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

function RiderNavigator() {
  const { isDark, theme } = useRyvvTheme();
  useRiderPushRegistration();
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

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <RyvvThemeProvider defaultMode="system" storageKey="ryvv_rider_theme">
          <RyvvAuthProvider storageKey="ryvv_rider_session_v1">
            <RiderNavigator />
          </RyvvAuthProvider>
        </RyvvThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(RootLayout);
