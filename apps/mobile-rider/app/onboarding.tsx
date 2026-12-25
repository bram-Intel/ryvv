import { Image, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from "react-native-svg";
import { RyvvButton, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_LOGO } from "../src/assets";

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const { theme, isDark } = useRyvvTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.container}>
        {/* Upper Hero: Large, unmistakable RYVV Logo ("Ride your visions velocity" crisp & legible) */}
        <View style={styles.brandStage}>
          <View
            style={[
              styles.logoContainer,
              isDark && {
                backgroundColor: theme.bg.inverse,
                borderRadius: 32,
                padding: 16,
                borderWidth: 1,
                borderColor: theme.border.brand,
                shadowColor: theme.brand.gradientFrom,
                shadowOpacity: 0.32,
                shadowRadius: 24,
                shadowOffset: { width: 0, height: 10 },
                elevation: 10
              }
            ]}
          >
            <Image
              source={RIDER_LOGO}
              style={isDark ? styles.logoImgDark : styles.logoImgLight}
              resizeMode="contain"
              accessibilityLabel="RYVV — Ride your visions velocity"
            />
          </View>

          <View style={styles.copyBlock}>
            <Text style={[styles.headline, { color: theme.text.primary }]}>
              Your journey,{"\n"}our priority.
            </Text>
            <Text style={[styles.subline, { color: theme.text.secondary }]}>
              Move across Lagos with transparent fares, 4-digit pickup PINs, and built-in safety on
              every trip.
            </Text>
          </View>
        </View>

        {/* Lower Stage: Low-slung 3D RYVV Go sedan grounded on a subtle velocity horizon + Primary CTA */}
        <View style={styles.bottomStage}>
          <View style={styles.carStage}>
            <Svg width={320} height={84} viewBox="0 0 320 84" style={styles.horizonSvg}>
              <Defs>
                <LinearGradient id="ryvvHorizonLine" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={theme.brand.gradientFrom} stopOpacity="0" />
                  <Stop
                    offset="0.35"
                    stopColor={theme.brand.gradientFrom}
                    stopOpacity={isDark ? "0.65" : "0.35"}
                  />
                  <Stop
                    offset="0.65"
                    stopColor={theme.brand.gradientTo}
                    stopOpacity={isDark ? "0.85" : "0.55"}
                  />
                  <Stop offset="1" stopColor={theme.brand.gradientTo} stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Ellipse
                cx="160"
                cy="58"
                rx="96"
                ry="12"
                fill={theme.bg.subtleTint}
              />
              <Path
                d="M12 68 Q160 44 308 68"
                stroke="url(#ryvvHorizonLine)"
                strokeWidth="2.5"
                fill="none"
                strokeLinecap="round"
              />
            </Svg>

            <Image
              source={RIDER_FLEET_ICONS.GO}
              style={styles.carImg}
              resizeMode="contain"
              accessibilityLabel="RYVV Go vehicle"
            />
          </View>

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
    paddingHorizontal: 26,
    paddingTop: 32,
    paddingBottom: 24,
    justifyContent: "space-between",
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  brandStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
    paddingTop: 12
  },
  logoContainer: {
    alignItems: "center",
    justifyContent: "center"
  },
  logoImgLight: {
    width: 196,
    height: 196
  },
  logoImgDark: {
    width: 156,
    height: 156
  },
  copyBlock: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 4
  },
  headline: {
    fontSize: 33,
    fontWeight: "800",
    letterSpacing: -0.9,
    lineHeight: 39,
    textAlign: "center"
  },
  subline: {
    fontSize: 15,
    lineHeight: 22.5,
    textAlign: "center",
    maxWidth: 328
  },
  bottomStage: {
    gap: 18
  },
  carStage: {
    height: 132,
    alignItems: "center",
    justifyContent: "flex-end"
  },
  horizonSvg: {
    position: "absolute",
    bottom: 2
  },
  carImg: {
    width: 224,
    height: 124
  }
});
