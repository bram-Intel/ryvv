import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvBadge, RyvvButton, RyvvCard, useRyvvTheme } from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS } from "../../src/assets";

export default function RiderServicesScreen() {
  const { theme } = useRyvvTheme();
  const router = useRouter();

  const modules = [
    {
      key: "GO",
      title: "RYVV Ride",
      subtitle: "Everyday city rides, Comfort AC sedans, and Executive airport pickups across Lagos & Abuja.",
      live: true
    },
    {
      key: "DELIVERY",
      title: "RYVV Delivery",
      subtitle: "Same-day express courier bikes for documents, parcels, and local commerce.",
      live: false
    },
    {
      key: "FLIGHTS",
      title: "RYVV Flights",
      subtitle: "Book domestic and international flights seamlessly with airport transfer bundles.",
      live: false
    },
    {
      key: "LOGISTICS",
      title: "RYVV Logistics",
      subtitle: "Dedicated vans and scheduled B2B freight movement for growing businesses.",
      live: false
    }
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text.primary }]}>RYVV Ecosystem</Text>
          <Text style={[styles.sub, { color: theme.text.muted }]}>
            {RYVV_BRAND.tagline} — starting with RYVV Ride, scaling across mobility.
          </Text>
        </View>

        {modules.map((mod) => (
          <RyvvCard key={mod.key} elevated={mod.live} brandBorder={mod.live} style={styles.card}>
            <View style={styles.row}>
              <Image source={RIDER_FLEET_ICONS[mod.key]} style={styles.icon} resizeMode="contain" />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.titleRow}>
                  <Text style={[styles.cardTitle, { color: theme.text.primary }]}>{mod.title}</Text>
                  <RyvvBadge
                    label={mod.live ? "LIVE NOW" : "COMING SOON"}
                    tone={mod.live ? "success" : "neutral"}
                  />
                </View>
                <Text style={[styles.cardSub, { color: theme.text.secondary }]}>{mod.subtitle}</Text>
              </View>
            </View>
            {mod.live ? (
              <RyvvButton label="Book a Ride" onPress={() => router.push("/(tabs)")} />
            ) : null}
          </RyvvCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: 16,
    gap: 14,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  header: { gap: 4, marginBottom: 4 },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  sub: { fontSize: 13, lineHeight: 19 },
  card: { borderRadius: RYVV_RADII.container, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  icon: { width: 64, height: 54 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  cardSub: { fontSize: 13, lineHeight: 18 }
});
