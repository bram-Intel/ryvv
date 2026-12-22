import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Moon, Sun } from "lucide-react-native";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvButton, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_ILLUSTRATIONS, RIDER_LOGO } from "../src/assets";

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const { theme, isDark, toggleMode } = useRyvvTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.container}>
        {/* Minimal Brand Header */}
        <View style={styles.topRow}>
          <View style={styles.brandRow}>
            <View style={styles.logoFrame}>
              <Image source={RIDER_LOGO} style={styles.logoImg} resizeMode="contain" />
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.text.primary }]}>
                {RYVV_BRAND.name}
              </Text>
              <Text style={[styles.brandTag, { color: theme.text.muted }]}>
                {RYVV_BRAND.tagline}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={toggleMode}
            accessibilityRole="button"
            accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
            style={[
              styles.themeBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            {isDark ? (
              <Sun size={18} color={theme.text.primary} />
            ) : (
              <Moon size={18} color={theme.text.primary} />
            )}
          </Pressable>
        </View>

        {/* Centered Calm Hero Stage */}
        <View style={styles.centerStage}>
          <View
            style={[
              styles.artBackdrop,
              { backgroundColor: isDark ? "rgba(24, 160, 251, 0.08)" : "#F1F6FF" }
            ]}
          >
            <Image
              source={RIDER_ILLUSTRATIONS.welcomeCharacters}
              style={styles.artImg}
              resizeMode="contain"
            />
          </View>

          <Text style={[styles.headline, { color: theme.text.primary }]}>
            Your journey,{"\n"}our priority.
          </Text>
          <Text style={[styles.subline, { color: theme.text.secondary }]}>
            Move across Lagos and Abuja with state-vetted drivers, fair fares, and effortless
            safety on every trip.
          </Text>
        </View>

        {/* Bottom Primary CTA */}
        <View style={styles.footer}>
          <RyvvButton label="Get started" onPress={() => router.push("/auth")} />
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
    paddingTop: 14,
    paddingBottom: 24,
    justifyContent: "space-between",
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  logoFrame: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.input,
    backgroundColor: "#FFFFFF",
    padding: 5,
    borderWidth: 1,
    borderColor: "rgba(15, 23, 42, 0.08)"
  },
  logoImg: { width: "100%", height: "100%" },
  brandName: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  brandTag: { fontSize: 12, fontWeight: "500" },
  themeBtn: {
    width: 42,
    height: 42,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  centerStage: {
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 8
  },
  artBackdrop: {
    width: 248,
    height: 248,
    borderRadius: 124,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8
  },
  artImg: { width: 224, height: 224 },
  headline: {
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.8,
    lineHeight: 38,
    textAlign: "center"
  },
  subline: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center"
  },
  footer: {
    paddingTop: 12
  }
});
