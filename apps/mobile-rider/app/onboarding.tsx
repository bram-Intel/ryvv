import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowRight, Moon, ShieldCheck, Sun } from "lucide-react-native";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvBadge, RyvvButton, RyvvCard, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_LOGO } from "../src/assets";

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const { theme, isDark, toggleMode } = useRyvvTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View style={styles.logoWrap}>
              <Image source={RIDER_LOGO} style={styles.logo} resizeMode="contain" />
            </View>
            <View>
              <Text style={[styles.brandName, { color: theme.text.primary }]}>
                {RYVV_BRAND.name}
              </Text>
              <Text style={[styles.taglineSmall, { color: theme.text.muted }]}>
                {RYVV_BRAND.tagline}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={toggleMode}
            accessibilityRole="button"
            accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
            style={[
              styles.themeToggle,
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

        {/* Hero Copy */}
        <View style={styles.heroBlock}>
          <RyvvBadge label="LAGOS & ABUJA · NOW BOARDING" tone="brand" />
          <Text style={[styles.headline, { color: theme.text.primary }]}>
            Your Journey.{"\n"}
            <Text style={{ color: theme.brand.primary }}>Our Priority.</Text>
          </Text>
          <Text style={[styles.subline, { color: theme.text.secondary }]}>
            Name your fair fare or ride upfront — backed by state-vetted drivers, 4-digit pickup
            PINs, and instant-refund wallets.
          </Text>
        </View>

        {/* 3D Fleet Showcase Card */}
        <RyvvCard elevated brandBorder style={styles.showcaseCard}>
          <View style={styles.fleetRow}>
            {[
              { code: "GO", label: "RYVV Go", note: "City rides" },
              { code: "COMFORT", label: "Comfort", note: "AC sedans" },
              { code: "EXECUTIVE", label: "Executive", note: "VIP & airport" }
            ].map((item) => (
              <View
                key={item.code}
                style={[
                  styles.fleetItem,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Image
                  source={RIDER_FLEET_ICONS[item.code]}
                  style={styles.fleetImg}
                  resizeMode="contain"
                />
                <Text style={[styles.fleetTitle, { color: theme.text.primary }]}>
                  {item.label}
                </Text>
                <Text style={[styles.fleetNote, { color: theme.text.muted }]} numberOfLines={1}>
                  {item.note}
                </Text>
              </View>
            ))}
          </View>

          {/* Roadmap Ecosystem Strip */}
          <View style={[styles.ecosystemStrip, { borderTopColor: theme.border.subtle }]}>
            {[
              { key: "DELIVERY", label: "Delivery" },
              { key: "FLIGHTS", label: "Flights" },
              { key: "LOGISTICS", label: "Logistics" }
            ].map((mod) => (
              <View key={mod.key} style={styles.ecoPill}>
                <Image
                  source={RIDER_FLEET_ICONS[mod.key]}
                  style={styles.ecoIcon}
                  resizeMode="contain"
                />
                <View>
                  <Text style={[styles.ecoTitle, { color: theme.text.primary }]}>{mod.label}</Text>
                  <Text style={[styles.ecoSoon, { color: theme.text.muted }]}>Coming soon</Text>
                </View>
              </View>
            ))}
          </View>
        </RyvvCard>

        {/* Trust strip */}
        <View style={styles.trustRow}>
          <ShieldCheck size={16} color={theme.semantic.successText} />
          <Text style={[styles.trustText, { color: theme.text.secondary }]}>
            Verified LASDRI / Abuja KYC drivers · WhatsApp live trip sharing · Zero failed card holds
          </Text>
        </View>

        {/* Primary CTA */}
        <View style={styles.ctaStack}>
          <RyvvButton
            label="Get Started with RYVV"
            onPress={() => router.push("/auth")}
            rightIcon={<ArrowRight size={17} color={theme.text.onBrand} />}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
    justifyContent: "space-between",
    gap: 20
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoWrap: {
    width: 46,
    height: 46,
    borderRadius: RYVV_RADII.input,
    backgroundColor: "#FFFFFF",
    padding: 5,
    borderWidth: 1,
    borderColor: "rgba(15, 23, 42, 0.08)"
  },
  logo: { width: "100%", height: "100%" },
  brandName: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  taglineSmall: { fontSize: 12, fontWeight: "500" },
  themeToggle: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  heroBlock: { gap: 10 },
  headline: { fontSize: 34, fontWeight: "800", letterSpacing: -1, lineHeight: 40 },
  subline: { fontSize: 15, lineHeight: 22 },
  showcaseCard: { borderRadius: RYVV_RADII.container, padding: 14, gap: 14 },
  fleetRow: { flexDirection: "row", gap: 8 },
  fleetItem: {
    flex: 1,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 10,
    alignItems: "center",
    gap: 4
  },
  fleetImg: { width: 64, height: 48 },
  fleetTitle: { fontSize: 12, fontWeight: "800" },
  fleetNote: { fontSize: 11, fontWeight: "500", textAlign: "center" },
  ecosystemStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 6
  },
  ecoPill: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  ecoIcon: { width: 28, height: 28 },
  ecoTitle: { fontSize: 12, fontWeight: "700" },
  ecoSoon: { fontSize: 11, fontWeight: "500" },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 4
  },
  trustText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "500" },
  ctaStack: { gap: 10 }
});
