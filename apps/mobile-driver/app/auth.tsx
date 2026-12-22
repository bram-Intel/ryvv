import { useRouter } from "expo-router";
import { RyvvOtpAuthScreen } from "@ryvv/mobile-core";

export default function DriverAuthScreen() {
  const router = useRouter();
  return (
    <RyvvOtpAuthScreen
      intendedRole="DRIVER"
      onSuccess={() => router.replace("/(tabs)")}
    />
  );
}
