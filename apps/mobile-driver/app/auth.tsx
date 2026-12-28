import { useRouter } from "expo-router";
import { RyvvApiError, RyvvOtpAuthScreen, useRyvvAuth } from "@ryvv/mobile-core";

export default function DriverAuthScreen() {
  const router = useRouter();
  const { api } = useRyvvAuth();

  const handleSignedIn = async () => {
    try {
      const me = await api.getDriverProfile();
      if (me.driver.status !== "APPROVED") {
        router.replace("/(tabs)/kyc");
        return;
      }
      router.replace("/(tabs)");
    } catch (err) {
      if (err instanceof RyvvApiError && err.code === "DRIVER_PROFILE_NOT_FOUND") {
        router.replace("/(tabs)/kyc");
        return;
      }
      router.replace("/(tabs)");
    }
  };

  return (
    <RyvvOtpAuthScreen
      intendedRole="DRIVER"
      onSuccess={() => void handleSignedIn()}
    />
  );
}
