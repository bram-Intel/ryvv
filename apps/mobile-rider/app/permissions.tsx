import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import {
  RyvvButton,
  RyvvFadeSlide,
  RyvvFloatStage,
  RyvvPulseBeacon,
  useRyvvTheme
} from "@ryvv/mobile-core";

/** Crisp, dark-mode-native location permission primer with live vector radar stage */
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
          {/* Live Vector Location Radar Stage (zero PNG cutout artifacts in Dark/Light mode!) */}
          <RyvvFadeSlide delay={100} distance={18} scaleFrom={0.9}>
            <View
              style={[
                styles.radarStage,
                {
                  backgroundColor: isDark
                    ? "rgba(24, 160, 251, 0.08)"
                    : "rgba(11, 79, 217, 0.05)",
                  borderColor: theme.border.brand
                }
              ]}
            >
              {/* Concentric pulsing sonar */}
              <View style={styles.sonarCenter}>
                <RyvvPulseBeacon
                  color={theme.brand.velocitySky}
                  size={74}
                  ringScale={2.6}
                  duration={2100}
                />
              </View>

              {/* Orbital street ring lines */}
              <Svg width={212} height={212} viewBox="0 0 212 212" style={styles.orbitSvg}>
                <Circle
                  cx="106"
                  cy="106"
                  r="82"
                  stroke={theme.brand.velocitySky}
                  strokeOpacity={isDark ? 0.2 : 0.16}
                  strokeWidth="1.2"
                  strokeDasharray="6 6"
                  fill="none"
                />
                <Circle
                  cx="106"
                  cy="106"
                  r="52"
                  stroke={theme.brand.gradientFrom}
                  strokeOpacity={isDark ? 0.34 : 0.2}
                  strokeWidth="1.4"
                  fill="none"
                />
                {/* Satellite route dots */}
                <Circle cx="188" cy="106" r="4.5" fill={theme.brand.velocitySky} />
                <Circle cx="48" cy="48" r="3.5" fill={theme.brand.gradientFrom} fillOpacity={0.7} />
                <Circle cx="158" cy="164" r="3.5" fill={theme.brand.velocitySky} fillOpacity={0.65} />
              </Svg>

              {/* Floating Sculpted Electric Blue Pin */}
              <RyvvFloatStage amplitude={5} duration={2400}>
                <Svg width={78} height={90} viewBox="0 0 78 90" fill="none">
                  <Defs>
                    <LinearGradient id="ryvvPinGrad" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0" stopColor={theme.brand.gradientFrom} />
                      <Stop offset="1" stopColor={theme.brand.gradientTo} />
                    </LinearGradient>
                  </Defs>
                  <Path
                    d="M39 84C39 84 68 58.6 68 35.8C68 19.3 55 6 39 6C23 6 10 19.3 10 35.8C10 58.6 39 84 39 84Z"
                    fill="url(#ryvvPinGrad)"
                  />
                  <Circle cx="39" cy="35" r="12.5" fill="#FFFFFF" />
                  <Circle cx="39" cy="35" r="5.5" fill={theme.brand.primary} />
                </Svg>
              </RyvvFloatStage>
            </View>
          </RyvvFadeSlide>

          <RyvvFadeSlide delay={210} distance={22} style={styles.copyWrap}>
            <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
              PRECISION PICKUPS
            </Text>
            <Text style={[styles.title, { color: theme.text.primary }]}>
              Stay updated on your{"\n"}rides and arrivals
            </Text>
            <Text style={[styles.body, { color: theme.text.secondary }]}>
              Enable location while using RYVV so we can detect your pickup street automatically and
              match nearby drivers faster.
            </Text>
          </RyvvFadeSlide>
        </View>

        <RyvvFadeSlide delay={310} distance={22} style={styles.actions}>
          <RyvvButton label="Continue" loading={busy} onPress={() => void handleContinue()} />
          <RyvvButton
            label="Skip for now"
            variant="secondary"
            onPress={() => router.replace("/(tabs)")}
          />
        </RyvvFadeSlide>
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
    gap: 24
  },
  radarStage: {
    width: 212,
    height: 212,
    borderRadius: 106,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  sonarCenter: {
    position: "absolute",
    opacity: 0.35
  },
  orbitSvg: {
    position: "absolute"
  },
  copyWrap: {
    alignItems: "center",
    gap: 10
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4
  },
  title: {
    fontSize: 29,
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: 35,
    textAlign: "center"
  },
  body: {
    fontSize: 15,
    lineHeight: 22.5,
    textAlign: "center",
    paddingHorizontal: 10
  },
  actions: { gap: 10 }
});
