import { Image, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from "react-native-svg";
import {
  RyvvButton,
  RyvvFadeSlide,
  RyvvFloatStage,
  RyvvPulseBeacon,
  RyvvVelocityStreaks,
  useRyvvTheme
} from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_LOGO } from "../src/assets";

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const { theme, isDark } = useRyvvTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.container}>
        {/* Upper Hero: Staggered Reveal with Ambient Velocity Halo */}
        <View style={styles.brandStage}>
          <RyvvFadeSlide delay={120} distance={24} scaleFrom={0.86}>
            <View style={styles.crestAuraWrap}>
              <View style={styles.crestBeaconBackdrop}>
                <RyvvPulseBeacon
                  color={theme.brand.velocitySky}
                  size={84}
                  ringScale={2.2}
                  duration={2400}
                />
              </View>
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
                    shadowOpacity: 0.34,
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
            </View>
          </RyvvFadeSlide>

          <RyvvFadeSlide delay={240} distance={26} style={styles.copyBlock}>
            <Text style={[styles.headline, { color: theme.text.primary }]}>
              Your journey,{"\n"}our priority.
            </Text>
            <Text style={[styles.subline, { color: theme.text.secondary }]}>
              Move across Lagos with transparent fares, 4-digit pickup PINs, and built-in safety on
              every trip.
            </Text>
          </RyvvFadeSlide>
        </View>

        {/* Lower Stage: Live Velocity Streaks + Dramatic Sedan Drive-In + Liquid Sheen CTA */}
        <View style={styles.bottomStage}>
          <View style={styles.carStage}>
            <RyvvVelocityStreaks color={theme.brand.velocitySky} />

            <RyvvFadeSlide delay={300} distance={10} duration={540} style={styles.horizonSvg}>
              <Svg width={320} height={84} viewBox="0 0 320 84">
                <Defs>
                  <LinearGradient id="ryvvHorizonLine" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={theme.brand.gradientFrom} stopOpacity="0" />
                    <Stop
                      offset="0.35"
                      stopColor={theme.brand.gradientFrom}
                      stopOpacity={isDark ? "0.7" : "0.4"}
                    />
                    <Stop
                      offset="0.65"
                      stopColor={theme.brand.gradientTo}
                      stopOpacity={isDark ? "0.9" : "0.6"}
                    />
                    <Stop offset="1" stopColor={theme.brand.gradientTo} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Ellipse cx="160" cy="58" rx="96" ry="12" fill={theme.bg.subtleTint} />
                <Path
                  d="M12 68 Q160 44 308 68"
                  stroke="url(#ryvvHorizonLine)"
                  strokeWidth="2.5"
                  fill="none"
                  strokeLinecap="round"
                />
              </Svg>
            </RyvvFadeSlide>

            <RyvvFadeSlide delay={320} distance={10} slideX={-130} duration={620}>
              <RyvvFloatStage amplitude={5.5} duration={2500}>
                <Image
                  source={RIDER_FLEET_ICONS.GO}
                  style={styles.carImg}
                  resizeMode="contain"
                  accessibilityLabel="RYVV Go vehicle"
                />
              </RyvvFloatStage>
            </RyvvFadeSlide>
          </View>

          <RyvvFadeSlide delay={440} distance={24}>
            <RyvvButton label="Get started" onPress={() => router.push("/auth")} />
          </RyvvFadeSlide>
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
  crestAuraWrap: {
    alignItems: "center",
    justifyContent: "center"
  },
  crestBeaconBackdrop: {
    position: "absolute",
    opacity: 0.25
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
    height: 136,
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden"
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
