import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { useRyvvAuth, useRyvvTheme } from "@ryvv/mobile-core";

export default function RiderIndexGate() {
  const { session, bootstrapping } = useRyvvAuth();
  const { theme } = useRyvvTheme();

  if (bootstrapping) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg.canvas }]}>
        <ActivityIndicator size="large" color={theme.brand.primary} />
      </View>
    );
  }

  return <Redirect href={session ? "/(tabs)" : "/onboarding"} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" }
});
