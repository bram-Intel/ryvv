import { useRouter } from "expo-router";
import { RyvvOtpAuthScreen } from "@ryvv/mobile-core";
import { DRIVER_LOGO } from "../src/assets";

export default function DriverAuthScreen() {
  const router = useRouter();
  return (
    <RyvvOtpAuthScreen
      intendedRole="DRIVER"
      appSubtitle="Driver Partner App"
      headline="Drive on your terms in Lagos & Abuja."
      logoSource={DRIVER_LOGO}
      onSuccess={() => router.replace("/(tabs)")}
    />
  );
}
