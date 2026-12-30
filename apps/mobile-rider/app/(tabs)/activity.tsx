import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { formatNgnFromKobo } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvButton,
  RyvvDriverTrustSheet,
  RyvvEmptyReceiptArt,
  RyvvFadeSlide,
  RyvvPressableScale,
  RyvvPullToRefreshScrollView,
  RyvvSkeleton,
  RyvvSlidingPillTrack,
  RyvvTripRatingModal,
  RyvvTripReceiptModal,
  useRyvvAuth,
  useRyvvTheme,
  type TripHistoryDriverSummary,
  type TripRecord
} from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS } from "../../src/assets";

type FilterTab = "ALL" | "RIDE" | "DELIVERY";

const FILTER_TABS: readonly { id: FilterTab; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "RIDE", label: "City rides" },
  { id: "DELIVERY", label: "Delivery" }
];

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
  const { api, socket } = useRyvvAuth();
  const router = useRouter();

  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTrip, setSelectedTrip] = useState<TripRecord | null>(null);
  const [inspectDriver, setInspectDriver] = useState<TripHistoryDriverSummary | null>(null);
  const [rateModalTrip, setRateModalTrip] = useState<TripRecord | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const hasFocusedOnceRef = useRef(false);

  const loadHistory = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      try {
        const res = await api.getTripHistory(30, "RIDER");
        setTrips(res.trips);
      } catch {
        // keep previous list
      } finally {
        setLoadingInitial(false);
        setRefreshing(false);
      }
    },
    [api]
  );

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        setFocusTick((t) => t + 1);
      } else {
        hasFocusedOnceRef.current = true;
      }
      void loadHistory(false);
    }, [loadHistory])
  );

  // Real-time invalidation ONLY on terminal trip states (prevents redundant fetches during active rides)
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;
    const onTripState = (payload: { status?: string }) => {
      if (
        payload?.status === "COMPLETED" ||
        payload?.status === "CANCELLED_BY_RIDER" ||
        payload?.status === "CANCELLED_BY_DRIVER" ||
        payload?.status === "EXPIRED" ||
        payload?.status === "NO_DRIVER_FOUND"
      ) {
        void loadHistory(false);
      }
    };
    raw.on("trip:state:updated", onTripState);
    return () => {
      raw.off("trip:state:updated", onTripState);
    };
  }, [socket, loadHistory]);

  const filtered = useMemo(() => {
    if (filter === "DELIVERY") return [];
    return trips;
  }, [filter, trips]);

  const activeFilterIdx = Math.max(
    0,
    FILTER_TABS.findIndex((t) => t.id === filter)
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={() => void loadHistory(true)}
        contentContainerStyle={styles.scroll}
      >
        <RyvvFadeSlide triggerKey={focusTick} delay={40} distance={14}>
          <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>TRIP LEDGER</Text>
          <Text style={[styles.title, { color: theme.text.primary }]}>Activity</Text>
        </RyvvFadeSlide>

        {/* Spring-Gliding Filter Track */}
        <RyvvSlidingPillTrack
          count={FILTER_TABS.length}
          activeIndex={activeFilterIdx}
          pillBackground={theme.bg.subtleTint}
          pillBorderColor={theme.border.brand}
          padding={4}
          borderRadius={12}
          style={[
            styles.filterTrack,
            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
          ]}
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setFilter(tab.id)}
                style={styles.filterBtn}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? theme.text.brandAccent : theme.text.secondary }
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </RyvvSlidingPillTrack>

        {/* Sleek Shimmer Skeletons While Loading */}
        {loadingInitial || refreshing ? (
          <View style={styles.list}>
            {[0, 1, 2].map((i) => (
              <View
                key={`act-skel-${i}`}
                style={[
                  styles.tripCard,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <RyvvSkeleton width={60} height={60} borderRadius={14} />
                <View style={{ flex: 1, gap: 8 }}>
                  <RyvvSkeleton width="45%" height={11} borderRadius={6} />
                  <RyvvSkeleton width="85%" height={15} borderRadius={7} />
                  <View style={styles.metaRow}>
                    <RyvvSkeleton width={52} height={11} borderRadius={6} />
                    <RyvvSkeleton width={68} height={14} borderRadius={6} />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : filtered.length === 0 ? (
          <RyvvFadeSlide triggerKey={`${focusTick}-${filter}`} delay={80} distance={20} style={styles.emptyStage}>
            <View style={styles.receiptArtWrap}>
              <RyvvEmptyReceiptArt size={136} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>
              {filter === "DELIVERY" ? "RYVV Delivery launching soon" : "No past activity yet"}
            </Text>
            <Text style={[styles.emptySub, { color: theme.text.muted }]}>
              {filter === "DELIVERY"
                ? "Express parcel & dispatch riders are coming to Lagos next."
                : "Completed and cancelled RYVV rides will appear here with full fare receipts."}
            </Text>
            <View style={styles.emptyCta}>
              <RyvvButton label="Book a ride" onPress={() => router.push("/book")} />
            </View>
          </RyvvFadeSlide>
        ) : (
          <View style={styles.list}>
            {filtered.map((trip, idx) => {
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
                <RyvvFadeSlide
                  key={trip.id}
                  triggerKey={`${focusTick}-${filter}`}
                  delay={Math.min(idx * 65, 320)}
                  distance={18}
                  style={styles.group}
                >
                  <Text style={[styles.dateLabel, { color: theme.text.muted }]}>
                    {formatShortDate(trip.createdAt)}
                  </Text>
                  <RyvvPressableScale
                    scaleTo={0.985}
                    onPress={() => setSelectedTrip(trip)}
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
                  </RyvvPressableScale>
                </RyvvFadeSlide>
              );
            })}
          </View>
        )}
      </RyvvPullToRefreshScrollView>

      <RyvvTripReceiptModal
        trip={selectedTrip}
        perspective="RIDER"
        onClose={() => setSelectedTrip(null)}
        onOpenSupport={() => {
          setSelectedTrip(null);
          router.push("/support");
        }}
        onRepeatRide={(t) => {
          setSelectedTrip(null);
          router.push({
            pathname: "/book",
            params: {
              pickupName: t.pickupAddress.split(",")[0] ?? t.pickupAddress,
              pickupAddress: t.pickupAddress,
              pickupLat: String(t.pickupLat),
              pickupLng: String(t.pickupLng),
              dropoffName: t.dropoffAddress.split(",")[0] ?? t.dropoffAddress,
              dropoffAddress: t.dropoffAddress,
              dropoffLat: String(t.dropoffLat),
              dropoffLng: String(t.dropoffLng)
            }
          });
        }}
        onReturnRoute={(t) => {
          setSelectedTrip(null);
          router.push({
            pathname: "/book",
            params: {
              pickupName: t.dropoffAddress.split(",")[0] ?? t.dropoffAddress,
              pickupAddress: t.dropoffAddress,
              pickupLat: String(t.dropoffLat),
              pickupLng: String(t.dropoffLng),
              dropoffName: t.pickupAddress.split(",")[0] ?? t.pickupAddress,
              dropoffAddress: t.pickupAddress,
              dropoffLat: String(t.pickupLat),
              dropoffLng: String(t.pickupLng)
            }
          });
        }}
        onInspectDriver={(drv) => {
          setSelectedTrip(null);
          setInspectDriver(drv);
        }}
        onRateTrip={(t) => {
          setSelectedTrip(null);
          setRateModalTrip(t);
        }}
        onRemoveFromHistory={async (t) => {
          try {
            await api.hideTripFromHistory(t.id);
            setTrips((prev) => prev.filter((item) => item.id !== t.id));
            setSelectedTrip(null);
          } catch {
            // keep visible on network failure
          }
        }}
      />

      <RyvvDriverTrustSheet
        visible={Boolean(inspectDriver)}
        driverId={inspectDriver?.driverId ?? null}
        fallbackName={inspectDriver?.fullName}
        fallbackAvatarUrl={inspectDriver?.avatarUrl}
        onClose={() => setInspectDriver(null)}
      />

      <RyvvTripRatingModal
        visible={Boolean(rateModalTrip)}
        tripId={rateModalTrip?.id ?? null}
        subjectName={rateModalTrip?.driverSummary?.fullName ?? "your driver"}
        subjectAvatarUrl={rateModalTrip?.driverSummary?.avatarUrl ?? null}
        fareLabel={
          rateModalTrip
            ? formatNgnFromKobo(rateModalTrip.agreedFareKobo ?? rateModalTrip.proposedFareKobo)
            : undefined
        }
        onDone={() => {
          setRateModalTrip(null);
          void loadHistory(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 16,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.3, marginBottom: 2 },
  title: { fontSize: 29, fontWeight: "800", letterSpacing: -0.7 },
  filterTrack: {
    borderRadius: 15,
    borderWidth: 1
  },
  filterBtn: {
    flex: 1,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center"
  },
  filterText: { fontSize: 13, fontWeight: "700" },
  emptyStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 10
  },
  receiptArtWrap: { marginBottom: 6, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 20, fontWeight: "800" },
  emptySub: { fontSize: 14, textAlign: "center", lineHeight: 20, maxWidth: 280 },
  emptyCta: { width: "100%", marginTop: 18 },
  list: { gap: 14 },
  group: { gap: 6 },
  dateLabel: { fontSize: 12.5, fontWeight: "700", marginLeft: 2 },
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
