import { useRouter } from "expo-router";
import { RyvvOtpAuthScreen } from "@ryvv/mobile-core";
import { RIDER_LOGO } from "../src/assets";

export default function RiderAuthScreen() {
  const router = useRouter();
  return (
    <RyvvOtpAuthScreen
      intendedRole="RIDER"
      appSubtitle="Rider App"
      headline="Sign in to book your next ride."
      logoSource={RIDER_LOGO}
      onSuccess={() => router.replace("/(tabs)")}
    />
  );
}
