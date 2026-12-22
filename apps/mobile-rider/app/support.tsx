import { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft, ChevronRight } from "lucide-react-native";
import { formatNgnFromKobo } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvAuth, useRyvvTheme, type TripRecord } from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS } from "../src/assets";

export default function RiderSupportScreen() {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();
  const router = useRouter();
  const [trips, setTrips] = useState<TripRecord[]>([]);

  useEffect(() => {
    void api
      .getTripHistory(10)
      .then((res) => setTrips(res.trips))
      .catch(() => undefined);
  }, [api]);

  const openSupportEmail = (subject: string) => {
    void Linking.openURL(
      `mailto:support@ryvv.net?subject=${encodeURIComponent(subject)}`
    ).catch(() => undefined);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
            <ArrowLeft size={22} color={theme.text.primary} />
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text.primary }]}>Support</Text>
          <View style={styles.backBtn} />
        </View>

        <Text style={[styles.heading, { color: theme.text.primary }]}>
          Which trip do you need{"\n"}help with?
        </Text>

        <Pressable
          onPress={() => openSupportEmail("RYVV General Support Enquiry")}
          style={[
            styles.generalBtn,
            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
          ]}
        >
          <Text style={[styles.generalText, { color: theme.text.primary }]}>
            Unrelated to my trip
          </Text>
          <ChevronRight size={18} color={theme.text.secondary} />
        </Pressable>

        {trips.length === 0 ? (
          <Text style={[styles.empty, { color: theme.text.muted }]}>
            No recent trips found. Tap &ldquo;Unrelated to my trip&rdquo; above to reach RYVV
            Support directly.
          </Text>
        ) : (
          trips.map((trip) => (
            <Pressable
              key={trip.id}
              onPress={() => openSupportEmail(`RYVV Trip Help #${trip.id.slice(0, 8)}`)}
              style={[
                styles.tripRow,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <View style={[styles.thumb, { backgroundColor: theme.bg.canvas }]}>
                <Image
                  source={RIDER_FLEET_ICONS.GO}
                  style={styles.carImg}
                  resizeMode="contain"
                />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[styles.status, { color: theme.text.muted }]}>
                  {trip.status.replace(/_/g, " ")}
                </Text>
                <Text style={[styles.dest, { color: theme.text.primary }]} numberOfLines={1}>
                  {trip.dropoffAddress}
                </Text>
                <Text style={[styles.fare, { color: theme.text.secondary }]}>
                  {formatNgnFromKobo(trip.agreedFareKobo ?? trip.proposedFareKobo)}
                </Text>
              </View>
              <ChevronRight size={18} color={theme.text.muted} />
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 16,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 52
  },
  backBtn: { width: 44, height: 44, justifyContent: "center" },
  navTitle: { fontSize: 18, fontWeight: "800" },
  heading: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5, lineHeight: 32 },
  generalBtn: {
    minHeight: 56,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  generalText: { fontSize: 15, fontWeight: "700" },
  empty: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  tripRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 14
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: RYVV_RADII.input,
    alignItems: "center",
    justifyContent: "center"
  },
  carImg: { width: 44, height: 32 },
  status: { fontSize: 12, fontWeight: "700" },
  dest: { fontSize: 15, fontWeight: "800" },
  fare: { fontSize: 13, fontWeight: "700" }
});
