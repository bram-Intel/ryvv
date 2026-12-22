import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { formatNgnFromKobo } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvButton,
  useRyvvAuth,
  useRyvvTheme,
  type TripRecord
} from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_ILLUSTRATIONS } from "../../src/assets";

type FilterTab = "ALL" | "RIDE" | "DELIVERY";

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export default function RiderActivityScreen() {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();
  const router = useRouter();

  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadHistory = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await api.getTripHistory(30);
      setTrips(res.trips);
    } catch {
      // keep previous list
    } finally {
      setRefreshing(false);
    }
  }, [api]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filtered = useMemo(() => {
    if (filter === "DELIVERY") return [];
    return trips;
  }, [filter, trips]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadHistory()} />
        }
      >
        <Text style={[styles.title, { color: theme.text.primary }]}>Activity</Text>

        {/* Clean Filter Pills */}
        <View style={styles.filterRow}>
          {(
            [
              { id: "ALL", label: "All" },
              { id: "RIDE", label: "City rides" },
              { id: "DELIVERY", label: "Delivery" }
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setFilter(tab.id)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? theme.text.primary : theme.bg.surface,
                    borderColor: active ? theme.text.primary : theme.border.subtle
                  }
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? theme.bg.canvas : theme.text.secondary }
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {filtered.length === 0 ? (
          <View style={styles.emptyStage}>
            <Image
              source={RIDER_ILLUSTRATIONS.emptyReceipt}
              style={styles.receiptImg}
              resizeMode="contain"
            />
            <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>
              No past activity
            </Text>
            <Text style={[styles.emptySub, { color: theme.text.muted }]}>
              Completed and cancelled RYVV rides will appear here with full fare receipts.
            </Text>
            <View style={styles.emptyCta}>
              <RyvvButton label="Book a ride" onPress={() => router.push("/book")} />
            </View>
          </View>
        ) : (
          <View style={styles.list}>
            {filtered.map((trip) => {
              const cancelled =
                trip.status === "CANCELLED_BY_RIDER" ||
                trip.status === "CANCELLED_BY_DRIVER" ||
                trip.status === "EXPIRED" ||
                trip.status === "NO_DRIVER_FOUND";
              const statusText =
                trip.status === "CANCELLED_BY_RIDER"
                  ? "You cancelled"
                  : trip.status === "CANCELLED_BY_DRIVER"
                    ? "Driver cancelled"
                    : trip.status === "COMPLETED"
                      ? trip.pickupAddress
                      : trip.status.replace(/_/g, " ");

              return (
                <View key={trip.id} style={styles.group}>
                  <Text style={[styles.dateLabel, { color: theme.text.muted }]}>
                    {formatShortDate(trip.createdAt)}
                  </Text>
                  <View
                    style={[
                      styles.tripCard,
                      { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                    ]}
                  >
                    <View
                      style={[
                        styles.thumbBox,
                        { backgroundColor: theme.bg.canvas }
                      ]}
                    >
                      <Image
                        source={RIDER_FLEET_ICONS.GO}
                        style={styles.carThumb}
                        resizeMode="contain"
                      />
                    </View>

                    <View style={{ flex: 1, gap: 3 }}>
                      <Text
                        style={[
                          styles.statusLine,
                          {
                            color: cancelled
                              ? theme.semantic.dangerText
                              : theme.text.muted
                          }
                        ]}
                        numberOfLines={1}
                      >
                        {statusText}
                      </Text>
                      <Text
                        style={[styles.destLine, { color: theme.text.primary }]}
                        numberOfLines={1}
                      >
                        {trip.dropoffAddress}
                      </Text>
                      <View style={styles.metaRow}>
                        <Text style={[styles.timeText, { color: theme.text.muted }]}>
                          {formatTime(trip.createdAt)}
                        </Text>
                        <Text style={[styles.fareText, { color: theme.text.primary }]}>
                          {cancelled
                            ? "₦0"
                            : formatNgnFromKobo(trip.agreedFareKobo ?? trip.proposedFareKobo)}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 16,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.6 },
  filterRow: { flexDirection: "row", gap: 8 },
  filterPill: {
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9
  },
  filterText: { fontSize: 13, fontWeight: "700" },
  emptyStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 10
  },
  receiptImg: { width: 130, height: 130, marginBottom: 6 },
  emptyTitle: { fontSize: 20, fontWeight: "800" },
  emptySub: { fontSize: 14, textAlign: "center", lineHeight: 20, maxWidth: 280 },
  emptyCta: { width: "100%", marginTop: 18 },
  list: { gap: 14 },
  group: { gap: 6 },
  dateLabel: { fontSize: 13, fontWeight: "700", marginLeft: 2 },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 14
  },
  thumbBox: {
    width: 60,
    height: 60,
    borderRadius: RYVV_RADII.input,
    alignItems: "center",
    justifyContent: "center",
    padding: 6
  },
  carThumb: { width: 48, height: 36 },
  statusLine: { fontSize: 12, fontWeight: "700" },
  destLine: { fontSize: 15, fontWeight: "800" },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2
  },
  timeText: { fontSize: 13, fontWeight: "500" },
  fareText: { fontSize: 15, fontWeight: "800" }
});
