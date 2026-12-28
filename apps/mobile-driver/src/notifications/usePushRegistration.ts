import { useEffect, useRef } from "react";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { useRyvvAuth } from "@ryvv/mobile-core";

/**
 * Registers the driver device's native FCM (Android) / Expo push token with
 * POST /v1/auth/push-token so backgrounded drivers receive high-priority ride offers.
 * Safely no-ops on web and inside Expo Go (SDK 53+ removed remote push from Expo Go).
 */
export function useDriverPushRegistration() {
  const { api, session } = useRyvvAuth();
  const registeredTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const isNativeBuild =
      Platform.OS !== "web" && Constants.executionEnvironment !== "storeClient";
    if (!isNativeBuild) return;

    const userId = session?.user?.id;
    if (!userId) {
      const prev = registeredTokenRef.current;
      if (prev) {
        registeredTokenRef.current = null;
        void api.unregisterPushToken(prev).catch(() => undefined);
      }
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const Notifications = await import("expo-notifications");
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false
          })
        });

        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("ryvv-dispatch", {
            name: "RYVV Ride Dispatch",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 300, 150, 300],
            lightColor: "#0066FF"
          });
        }

        const perms = await Notifications.getPermissionsAsync();
        let finalStatus = perms.status;
        if (finalStatus !== "granted") {
          const requested = await Notifications.requestPermissionsAsync();
          finalStatus = requested.status;
        }
        if (finalStatus !== "granted" || cancelled) return;

        let token: string | null = null;
        if (Platform.OS === "android") {
          const nativeToken = await Notifications.getDevicePushTokenAsync().catch(() => null);
          if (nativeToken?.data && typeof nativeToken.data === "string") {
            token = nativeToken.data;
          }
        }
        if (!token) {
          const projectId =
            Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
          const expoToken = await Notifications.getExpoPushTokenAsync(
            projectId ? { projectId } : undefined
          ).catch(() => null);
          token = expoToken?.data ?? null;
        }

        if (!token || cancelled || registeredTokenRef.current === token) return;

        await api.registerPushToken({
          token,
          platform: Platform.OS === "ios" ? "ios" : "android"
        });
        registeredTokenRef.current = token;
      } catch {
        // Non-blocking: push registration retries automatically on next session mount
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [api, session?.user?.id]);
}
