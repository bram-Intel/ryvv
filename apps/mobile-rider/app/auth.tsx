import { useRouter } from "expo-router";
import { RyvvOtpAuthScreen } from "@ryvv/mobile-core";

export default function RiderAuthScreen() {
  const router = useRouter();
  return (
    <RyvvOtpAuthScreen
      intendedRole="RIDER"
      onBack={() => router.back()}
      onSuccess={(isNewUser) => {
        router.replace(isNewUser ? "/permissions" : "/(tabs)");
      }}
    />
  );
}
