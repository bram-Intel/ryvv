import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { RyvvButton, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_ILLUSTRATIONS } from "../src/assets";

/** Calm Bolt-style permission primer shown once after first sign-up */
export default function RiderPermissionsScreen() {
  const router = useRouter();
  const { theme, isDark } = useRyvvTheme();
  const [busy, setBusy] = useState(false);

  const handleContinue = async () => {
    setBusy(true);
    try {
      await Location.requestForegroundPermissionsAsync().catch(() => undefined);
    } finally {
      setBusy(false);
      router.replace("/(tabs)");
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.container}>
        <View style={styles.center}>
          <View
            style={[
              styles.halo,
              { backgroundColor: isDark ? "rgba(24, 160, 251, 0.08)" : "#F1F6FF" }
            ]}
          >
            <Image
              source={RIDER_ILLUSTRATIONS.welcomeCharacters}
              style={styles.img}
              resizeMode="contain"
            />
          </View>

          <Text style={[styles.title, { color: theme.text.primary }]}>
            Stay updated on your{"\n"}rides and arrivals
          </Text>
          <Text style={[styles.body, { color: theme.text.secondary }]}>
            Enable location while using RYVV so we can detect your pickup street automatically and
            match nearby drivers faster.
          </Text>
        </View>

        <View style={styles.actions}>
          <RyvvButton label="Continue" loading={busy} onPress={() => void handleContinue()} />
          <RyvvButton
            label="Skip for now"
            variant="secondary"
            onPress={() => router.replace("/(tabs)")}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingBottom: 28,
    paddingTop: 24,
    justifyContent: "space-between",
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16
  },
  halo: {
    width: 224,
    height: 224,
    borderRadius: 112,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6
  },
  img: { width: 200, height: 200 },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    lineHeight: 34,
    textAlign: "center"
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    paddingHorizontal: 10
  },
  actions: { gap: 10 }
});
