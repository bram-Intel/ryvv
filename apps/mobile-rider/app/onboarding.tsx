import { Image, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from "react-native-svg";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvButton, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_LOGO } from "../src/assets";

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const { theme, isDark } = useRyvvTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.container}>
        {/* Quiet top brand bar — respects system theme automatically (toggle in Settings) */}
        <View style={styles.topRow}>
          <View
            style={[
              styles.taglinePill,
              {
                backgroundColor: isDark ? "rgba(24, 160, 251, 0.12)" : "#EBF3FF",
                borderColor: theme.border.brand
              }
            ]}
          >
            <View style={[styles.taglineDot, { backgroundColor: theme.brand.velocitySky }]} />
            <Text style={[styles.taglineText, { color: theme.text.brandAccent }]}>
              {RYVV_BRAND.tagline}
            </Text>
          </View>
        </View>

        {/* Hero Brand & Mobility Stage — Zero white cutout halo on Light or Dark mode */}
        <View style={styles.centerStage}>
          <View style={styles.heroGraphic}>
            {/* Subtle electric-blue concentric velocity aura */}
            <View
              style={[
                styles.auraOuter,
                {
                  backgroundColor: isDark ? "rgba(11, 79, 217, 0.12)" : "rgba(11, 79, 217, 0.05)",
                  borderColor: isDark ? "rgba(24, 160, 251, 0.18)" : "rgba(11, 79, 217, 0.10)"
                }
              ]}
            />
            <View
              style={[
                styles.auraInner,
                {
                  backgroundColor: isDark ? "rgba(24, 160, 251, 0.10)" : "rgba(24, 160, 251, 0.07)"
                }
              ]}
            />

            {/* Kinetic Route Arc SVG */}
            <Svg width={290} height={190} viewBox="0 0 290 190" style={styles.routeArc}>
              <Defs>
                <LinearGradient id="ryvvArc" x1="0" y1="1" x2="1" y2="0">
                  <Stop offset="0" stopColor="#0B4FD9" stopOpacity="0.15" />
                  <Stop offset="0.55" stopColor="#18A0FB" stopOpacity="0.95" />
                  <Stop offset="1" stopColor="#38BDF8" stopOpacity="0.25" />
                </LinearGradient>
              </Defs>
              <Path
                d="M18 148 C 72 62, 198 48, 272 118"
                stroke="url(#ryvvArc)"
                strokeWidth="3.5"
                strokeDasharray="6 6"
                fill="none"
                strokeLinecap="round"
              />
              <Circle cx="36" cy="126" r="5" fill="#0B4FD9" />
              <Circle cx="242" cy="94" r="5" fill="#18A0FB" />
            </Svg>

            {/* Centered RYVV Logo Emblem */}
            <View
              style={[
                styles.heroLogoCard,
                {
                  borderColor: isDark ? "rgba(24, 160, 251, 0.35)" : "rgba(11, 79, 217, 0.12)"
                }
              ]}
            >
              <Image source={RIDER_LOGO} style={styles.heroLogoImg} resizeMode="contain" />
            </View>

            {/* Sleek transparent 3D RYVV Go Sedan */}
            <Image
              source={RIDER_FLEET_ICONS.GO}
              style={styles.heroCarImg}
              resizeMode="contain"
            />
          </View>

          <Text style={[styles.brandWordmark, { color: theme.text.brandAccent }]}>
            {RYVV_BRAND.name}
          </Text>
          <Text style={[styles.headline, { color: theme.text.primary }]}>
            Your journey,{"\n"}our priority.
          </Text>
          <Text style={[styles.subline, { color: theme.text.secondary }]}>
            Move across Lagos with transparent fares, 4-digit pickup PINs, and built-in safety on
            every trip.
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
    paddingTop: 18,
    paddingBottom: 26,
    justifyContent: "space-between",
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  topRow: {
    alignItems: "center",
    paddingTop: 6
  },
  taglinePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1
  },
  taglineDot: { width: 6, height: 6, borderRadius: 3 },
  taglineText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2
  },
  centerStage: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 6
  },
  heroGraphic: {
    width: 290,
    height: 230,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8
  },
  auraOuter: {
    position: "absolute",
    width: 236,
    height: 236,
    borderRadius: 118,
    borderWidth: 1
  },
  auraInner: {
    position: "absolute",
    width: 168,
    height: 168,
    borderRadius: 84
  },
  routeArc: {
    position: "absolute",
    top: 26
  },
  heroLogoCard: {
    width: 82,
    height: 82,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    padding: 10,
    borderWidth: 1.5,
    marginBottom: 18,
    shadowColor: "#0B4FD9",
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8
  },
  heroLogoImg: { width: "100%", height: "100%" },
  heroCarImg: {
    width: 205,
    height: 112,
    marginTop: -24
  },
  brandWordmark: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 3.2
  },
  headline: {
    fontSize: 33,
    fontWeight: "800",
    letterSpacing: -0.8,
    lineHeight: 39,
    textAlign: "center"
  },
  subline: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 320
  },
  footer: {
    paddingTop: 12
  }
});
