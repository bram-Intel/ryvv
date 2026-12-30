import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { AlertTriangle, ChevronRight, ExternalLink } from "lucide-react-native";
import { formatNgnFromKobo } from "@ryvv/shared";
import {
  RyvvBadge,
  RyvvButton,
  RyvvCardWaveIcon,
  RyvvCashIcon,
  RyvvEmptyReceiptArt,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvPullToRefreshScrollView,
  RyvvSkeleton,
  RyvvSlidingPillTrack,
  RyvvTripReceiptModal,
  useRyvvAuth,
  useRyvvTheme,
  type FinanceMeResponse,
  type TripRecord
} from "@ryvv/mobile-core";

type StatementTab = "TRIPS" | "LEDGER";

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatLedgerEntryTitle(rawType?: string | null): string {
  switch (rawType) {
    case "CASH_COMMISSION_ACCRUAL":
      return "Trip Commission";
    case "CASH_STATE_LEVY_ACCRUAL":
      return "Lagos Road Levy";
    case "DRIVER_NET_PAYOUT":
    case "DIRECT_PAYSTACK_DRIVER_NET":
      return "Digital Trip Payout";
    case "DRIVER_COMMISSION_SETTLEMENT":
      return "Commission Settlement";
    case "RIDER_WALLET_TOPUP":
      return "Wallet Top-up";
    default:
      return rawType
        ? rawType
            .toLowerCase()
            .replace(/_/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
        : "Ledger Entry";
  }
}

export default function DriverEarningsScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket } = useRyvvAuth();

  const [finance, setFinance] = useState<FinanceMeResponse | null>(null);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [selectedTrip, setSelectedTrip] = useState<TripRecord | null>(null);
  const [activeTab, setActiveTab] = useState<StatementTab>("TRIPS");
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [settling, setSettling] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const hasFocusedOnceRef = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const [finRes, tripRes] = await Promise.all([
          api.getFinanceSummary(),
          api.getTripHistory(30, "DRIVER").catch(() => ({ trips: [] }))
        ]);
        setFinance(finRes);
        setTrips(tripRes.trips);
      } catch (err) {
        setMsg((err as Error).message);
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
      void loadAll(false);
    }, [loadAll])
  );

  // Real-time invalidation ONLY on terminal trip states (eliminates background fetch storms during active rides)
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
        void loadAll(false);
      }
    };
    raw.on("trip:state:updated", onTripState);
    return () => {
      raw.off("trip:state:updated", onTripState);
    };
  }, [socket, loadAll]);

  const driverFin = finance?.driver;
  const owedKobo = driverFin?.commissionOwedKobo ?? 0;
  const ceilingKobo = driverFin?.debtCeilingKobo ?? 1_000_000;
  const ratioPct = Math.min(100, Math.round((owedKobo / Math.max(1, ceilingKobo)) * 100));

  const handleSettleCommission = async () => {
    setSettling(true);
    setMsg(null);
    try {
      const res = await api.initializeCommissionSettlement();
      if (res.transaction.authorizationUrl) {
        setMsg(
          `Paystack settlement initialized (Ref: ${res.transaction.reference}). Completing payment unlocks dispatch immediately.`
        );
        await Linking.openURL(res.transaction.authorizationUrl).catch(() => undefined);
      }
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setSettling(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={() => void loadAll(true)}
        contentContainerStyle={styles.scroll}
      >
        <RyvvFadeSlide triggerKey={focusTick} delay={40} distance={14}>
          <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>PARTNER LEDGER</Text>
          <Text style={[styles.title, { color: theme.text.primary }]}>Earnings &amp; Trips</Text>
        </RyvvFadeSlide>

        {loadingInitial ? (
          <View style={{ gap: 14 }}>
            <View
              style={[
                styles.capsule,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, padding: 18, gap: 10 }
              ]}
            >
              <RyvvSkeleton width={120} height={12} borderRadius={6} />
              <RyvvSkeleton width={170} height={34} borderRadius={10} />
              <RyvvSkeleton width="85%" height={13} borderRadius={6} />
            </View>
            <View
              style={[
                styles.capsule,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, padding: 18, gap: 12 }
              ]}
            >
              <RyvvSkeleton width={150} height={24} borderRadius={8} />
              <RyvvSkeleton width="100%" height={10} borderRadius={6} />
              <RyvvSkeleton width="100%" height={48} borderRadius={24} />
            </View>
          </View>
        ) : (
          <>
            {/* Hero Digital Earnings Capsule */}
            <RyvvFadeSlide triggerKey={focusTick} delay={90} distance={18}>
              <View
                style={[
                  styles.capsule,
                  styles.heroCapsule,
                  {
                    backgroundColor: isDark ? "rgba(11, 79, 217, 0.14)" : theme.bg.subtleTint,
                    borderColor: theme.border.brand
                  }
                ]}
              >
                <View style={styles.heroTop}>
                  <View>
                    <Text style={[styles.microLabel, { color: theme.text.brandAccent }]}>
                      DIGITAL EARNINGS BALANCE
                    </Text>
                    <Text style={[styles.bigAmount, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(driverFin?.earningsBalanceKobo ?? 0)}
                    </Text>
                  </View>
                  <RyvvIconBadge tone="brand" size={44}>
                    <RyvvCardWaveIcon size={21} color={theme.brand.velocitySky} />
                  </RyvvIconBadge>
                </View>
                <Text style={[styles.subNote, { color: theme.text.secondary }]}>
                  Net payout from Paystack digital rides. Cash &amp; direct transfer fares are
                  collected straight from riders.
                </Text>
              </View>
            </RyvvFadeSlide>

            {/* Cash Commission & Lagos Levy Debt Ceiling Capsule */}
            <RyvvFadeSlide triggerKey={focusTick} delay={150} distance={18}>
              <View
                style={[
                  styles.capsule,
                  styles.debtCapsule,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <View style={styles.debtHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.microLabel, { color: theme.text.muted }]}>
                      COMMISSION &amp; LAGOS LEVY OWED
                    </Text>
                    <Text style={[styles.debtValue, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(owedKobo)}
                    </Text>
                  </View>
                  <RyvvBadge
                    label={
                      driverFin?.dispatchBlockedByDebt ? "DISPATCH PAUSED" : `${ratioPct}% of cap`
                    }
                    tone={
                      driverFin?.dispatchBlockedByDebt
                        ? "danger"
                        : ratioPct >= 75
                          ? "warning"
                          : "success"
                    }
                  />
                </View>

                <View style={[styles.barTrack, { backgroundColor: theme.bg.canvas }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${ratioPct}%`,
                        backgroundColor: driverFin?.dispatchBlockedByDebt
                          ? theme.semantic.dangerText
                          : ratioPct >= 75
                            ? theme.semantic.warningText
                            : theme.brand.velocitySky
                      }
                    ]}
                  />
                </View>

                <Text style={[styles.subNote, { color: theme.text.muted }]}>
                  Debt ceiling: {formatNgnFromKobo(ceilingKobo)} · includes mandatory Lagos ₦20
                  flat road levy per completed Lagos trip.
                </Text>

                {driverFin?.dispatchBlockedByDebt ? (
                  <View
                    style={[
                      styles.alertBox,
                      {
                        backgroundColor: theme.semantic.dangerBg,
                        borderColor: theme.semantic.dangerBorder
                      }
                    ]}
                  >
                    <AlertTriangle size={16} color={theme.semantic.dangerText} />
                    <Text style={[styles.alertText, { color: theme.semantic.dangerText }]}>
                      Settle your balance via Paystack to unlock online dispatch immediately.
                    </Text>
                  </View>
                ) : null}

                {msg ? (
                  <Text style={[styles.msgText, { color: theme.text.brandAccent }]}>{msg}</Text>
                ) : null}

                <RyvvButton
                  label={
                    owedKobo > 0
                      ? `Settle ${formatNgnFromKobo(owedKobo)} via Paystack`
                      : "All Commission Cleared"
                  }
                  disabled={owedKobo <= 0}
                  loading={settling}
                  onPress={() => void handleSettleCommission()}
                  rightIcon={
                    owedKobo > 0 ? <ExternalLink size={15} color={theme.text.onBrand} /> : undefined
                  }
                />
              </View>
            </RyvvFadeSlide>

            {/* Spring-Gliding Switcher: Trip History vs Ledger Statement */}
            <RyvvFadeSlide triggerKey={focusTick} delay={210} distance={18} style={{ gap: 12 }}>
              <RyvvSlidingPillTrack
                count={2}
                activeIndex={activeTab === "TRIPS" ? 0 : 1}
                pillBackground={theme.bg.subtleTint}
                pillBorderColor={theme.border.brand}
                padding={4}
                borderRadius={12}
                style={[
                  styles.tabTrack,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Pressable onPress={() => setActiveTab("TRIPS")} style={styles.tabBtn}>
                  <Text
                    style={[
                      styles.tabLabel,
                      {
                        color:
                          activeTab === "TRIPS" ? theme.text.brandAccent : theme.text.secondary
                      }
                    ]}
                  >
                    Trip History ({trips.length})
                  </Text>
                </Pressable>
                <Pressable onPress={() => setActiveTab("LEDGER")} style={styles.tabBtn}>
                  <Text
                    style={[
                      styles.tabLabel,
                      {
                        color:
                          activeTab === "LEDGER" ? theme.text.brandAccent : theme.text.secondary
                      }
                    ]}
                  >
                    Ledger ({finance?.recentEntries.length ?? 0})
                  </Text>
                </Pressable>
              </RyvvSlidingPillTrack>

              {activeTab === "TRIPS" ? (
                trips.length === 0 ? (
                  <View style={styles.emptyStage}>
                    <RyvvEmptyReceiptArt size={120} />
                    <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>
                      No completed trips yet
                    </Text>
                    <Text style={[styles.emptySub, { color: theme.text.muted }]}>
                      Every completed Lagos ride with gross fare, commission, and net earnings will
                      appear here.
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.capsule,
                      { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                    ]}
                  >
                    {trips.map((trip, idx) => {
                      const cancelled =
                        trip.status === "CANCELLED_BY_RIDER" ||
                        trip.status === "CANCELLED_BY_DRIVER" ||
                        trip.status === "EXPIRED";
                      return (
                        <Pressable
                          key={trip.id}
                          onPress={() => setSelectedTrip(trip)}
                          style={[
                            styles.rowItem,
                            idx < trips.length - 1 && {
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: theme.border.subtle
                            }
                          ]}
                        >
                          <RyvvIconBadge tone={cancelled ? "danger" : "brand"} size={38}>
                            <RyvvCashIcon
                              size={18}
                              color={
                                cancelled ? theme.semantic.dangerText : theme.brand.velocitySky
                              }
                            />
                          </RyvvIconBadge>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={[styles.rowTitle, { color: theme.text.primary }]}
                              numberOfLines={1}
                            >
                              {trip.dropoffAddress}
                            </Text>
                            <Text style={[styles.rowMeta, { color: theme.text.muted }]}>
                              {formatShortDate(trip.createdAt)} ·{" "}
                              {cancelled ? trip.status.replace(/_/g, " ") : trip.paymentMethod}
                            </Text>
                          </View>
                          <View style={{ alignItems: "flex-end" }}>
                            <Text
                              style={[
                                styles.rowAmount,
                                {
                                  color: cancelled
                                    ? theme.semantic.dangerText
                                    : theme.semantic.successText
                                }
                              ]}
                            >
                              {cancelled
                                ? "₦0"
                                : formatNgnFromKobo(
                                    trip.driverNetKobo ??
                                      trip.agreedFareKobo ??
                                      trip.proposedFareKobo
                                  )}
                            </Text>
                            {!cancelled && trip.driverNetKobo != null ? (
                              <Text style={[styles.rowNetTag, { color: theme.text.muted }]}>
                                Net
                              </Text>
                            ) : null}
                          </View>
                          <ChevronRight size={16} color={theme.text.muted} />
                        </Pressable>
                      );
                    })}
                  </View>
                )
              ) : (finance?.recentEntries ?? []).length === 0 ? (
                <View style={styles.emptyStage}>
                  <RyvvEmptyReceiptArt size={120} />
                  <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>
                    No ledger entries yet
                  </Text>
                  <Text style={[styles.emptySub, { color: theme.text.muted }]}>
                    Trip payouts, cash commission accruals, and Paystack settlements appear here.
                  </Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.capsule,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  {(finance?.recentEntries ?? []).map((entry, idx, arr) => {
                    const amountKobo = Number(entry?.amountKobo ?? 0);
                    const positive = amountKobo >= 0;
                    return (
                      <View
                        key={entry.id}
                        style={[
                          styles.rowItem,
                          idx < arr.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: theme.border.subtle
                          }
                        ]}
                      >
                        <RyvvIconBadge tone={positive ? "success" : "neutral"} size={36}>
                          <RyvvCashIcon
                            size={17}
                            color={positive ? theme.semantic.successText : theme.text.secondary}
                          />
                        </RyvvIconBadge>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                            {formatLedgerEntryTitle(entry?.entryType)}
                          </Text>
                          <Text
                            style={[styles.rowMeta, { color: theme.text.muted }]}
                            numberOfLines={1}
                          >
                            {entry?.description ?? formatShortDate(entry.createdAt)} ·{" "}
                            {formatShortDate(entry.createdAt)}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.rowAmount,
                            {
                              color: positive
                                ? theme.semantic.successText
                                : theme.semantic.warningText
                            }
                          ]}
                        >
                          {positive ? "+" : "-"}
                          {formatNgnFromKobo(Math.abs(amountKobo))}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </RyvvFadeSlide>
          </>
        )}
      </RyvvPullToRefreshScrollView>

      <RyvvTripReceiptModal
        trip={selectedTrip}
        perspective="DRIVER"
        onClose={() => setSelectedTrip(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 34,
    gap: 14,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.3, marginBottom: 2 },
  title: { fontSize: 29, fontWeight: "800", letterSpacing: -0.7 },
  capsule: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden"
  },
  heroCapsule: { padding: 18, gap: 10 },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  microLabel: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9 },
  bigAmount: { fontSize: 34, fontWeight: "900", letterSpacing: -0.9, marginTop: 2 },
  subNote: { fontSize: 12.5, lineHeight: 18.5 },
  debtCapsule: { padding: 18, gap: 12 },
  debtHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  debtValue: { fontSize: 25, fontWeight: "900", marginTop: 2, letterSpacing: -0.4 },
  barTrack: { height: 9, borderRadius: 6, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 6 },
  alertBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    padding: 11
  },
  alertText: { flex: 1, fontSize: 12, fontWeight: "700", lineHeight: 17 },
  msgText: { fontSize: 12, fontWeight: "600", lineHeight: 18 },
  tabTrack: { borderRadius: 15, borderWidth: 1 },
  tabBtn: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center" },
  tabLabel: { fontSize: 13, fontWeight: "700" },
  emptyStage: { alignItems: "center", paddingVertical: 28, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: "800" },
  emptySub: { fontSize: 13, textAlign: "center", lineHeight: 19, maxWidth: 280 },
  rowItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  rowTitle: { fontSize: 14.5, fontWeight: "700" },
  rowMeta: { fontSize: 12, marginTop: 2 },
  rowAmount: { fontSize: 15, fontWeight: "800" },
  rowNetTag: { fontSize: 10.5, fontWeight: "700", marginTop: 1 }
});
