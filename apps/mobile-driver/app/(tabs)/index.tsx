import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Power,
  RefreshCw,
  ShieldAlert
} from "lucide-react-native";
import {
  formatCommissionPercent,
  formatNgnFromKobo,
  type DriverEarningsBreakdown,
  type ResolvedTripPricingMode,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvApiError,
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  RyvvInteractiveMap,
  useRyvvAuth,
  useRyvvTheme,
  type DriverMeResponse,
  type TripRecord
} from "@ryvv/mobile-core";
import { BackgroundLocationDisclosure } from "../../src/components/BackgroundLocationDisclosure";
import {
  startDriverBackgroundTracking,
  stopDriverBackgroundTracking
} from "../../src/tasks/background-location";

interface IncomingTripRequest {
  tripId: string;
  pricingMode: ResolvedTripPricingMode;
  pickupAddress: string;
  dropoffAddress: string;
  pickup: { lat: number; lng: number };
  dropoff: { lat: number; lng: number };
  proposedFareKobo: number;
  distanceMeters: number;
  expiresAtIso: string;
  earningsBreakdown?: DriverEarningsBreakdown;
}

const COUNTER_DELTAS_KOBO = [0, 30_000, 50_000, 100_000] as const;

export default function DriverDispatchScreen() {
  const { theme } = useRyvvTheme();
  const { api, socket, socketConnected } = useRyvvAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<DriverMeResponse | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [showDisclosure, setShowDisclosure] = useState(false);

  const [incomingRequests, setIncomingRequests] = useState<IncomingTripRequest[]>([]);
  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [pickupPinInput, setPickupPinInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "info" | "err"; text: string } | null>(null);

  const loadDriverState = useCallback(async () => {
    try {
      const me = await api.getDriverProfile();
      setProfile(me);
      setNeedsOnboarding(false);
      setIsOnline(me.driver.isOnline);
    } catch (err) {
      if (err instanceof RyvvApiError && err.code === "DRIVER_PROFILE_NOT_FOUND") {
        setNeedsOnboarding(true);
        setProfile(null);
      }
    }

    try {
      const active = await api.getActiveTrip();
      setActiveTrip(active.activeTrip);
      if (active.activeTrip) {
        socket.joinTripRoom(active.activeTrip.id);
      }
    } catch {
      // ignore offline
    }
  }, [api, socket]);

  useEffect(() => {
    void loadDriverState();
  }, [loadDriverState, socketConnected]);

  // Real-time Socket.IO incoming trip requests & trip state transitions
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;

    const onTripRequest = (payload: IncomingTripRequest) => {
      setIncomingRequests((prev) => {
        const filtered = prev.filter((r) => r.tripId !== payload.tripId);
        return [payload, ...filtered];
      });
    };

    const onTripState = (payload: TripStateUpdatePayload) => {
      setActiveTrip((prev) =>
        prev && prev.id === payload.tripId
          ? {
              ...prev,
              status: payload.status,
              version: payload.version,
              agreedFareKobo: payload.agreedFareKobo
            }
          : prev
      );
      if (
        payload.status === "COMPLETED" ||
        payload.status === "CANCELLED_BY_RIDER" ||
        payload.status === "CANCELLED_BY_DRIVER" ||
        payload.status === "EXPIRED" ||
        payload.status === "NO_DRIVER_FOUND"
      ) {
        socket.leaveTripRoom(payload.tripId);
        void loadDriverState();
      }
    };

    raw.on("driver:trip:request", onTripRequest);
    raw.on("trip:state:updated", onTripState);

    return () => {
      raw.off("driver:trip:request", onTripRequest);
      raw.off("trip:state:updated", onTripState);
    };
  }, [socket, socketConnected, loadDriverState]);

  const executeGoOnline = async () => {
    setShowDisclosure(false);
    setBusy(true);
    setBanner(null);
    try {
      let coords = { lat: 6.4478, lng: 3.4723 }; // Default Lekki anchor if simulator/web
      if (Platform.OS !== "web") {
        const trackingStarted = await startDriverBackgroundTracking();
        if (!trackingStarted) {
          setBanner({
            kind: "err",
            text: "Background location permission is required to receive nearby trip requests."
          });
          return;
        }
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        }).catch(() => null);
        if (loc) {
          coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
        }
      }

      await api.setDriverAvailability(true, coords);
      setIsOnline(true);
      setBanner({
        kind: "info",
        text: "You are ONLINE. Listening for nearby Lagos & Abuja trip requests."
      });
    } catch (err) {
      await stopDriverBackgroundTracking();
      setIsOnline(false);
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAvailability = async () => {
    if (!isOnline) {
      if (Platform.OS === "web") {
        await executeGoOnline();
      } else {
        setShowDisclosure(true);
      }
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      await api.setDriverAvailability(false);
      await stopDriverBackgroundTracking();
      setIsOnline(false);
      setIncomingRequests([]);
      setBanner({ kind: "info", text: "You are OFFLINE. Background location tracking stopped." });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleSendOffer = async (req: IncomingTripRequest, deltaKobo: number) => {
    setBusy(true);
    setBanner(null);
    try {
      const offeredFareKobo = req.proposedFareKobo + deltaKobo;
      await api.submitDriverOffer(req.tripId, { offeredFareKobo, etaSeconds: 240 });
      setIncomingRequests((prev) => prev.filter((r) => r.tripId !== req.tripId));
      setBanner({
        kind: "info",
        text: `Sent offer of ${formatNgnFromKobo(offeredFareKobo)} to rider. Waiting for acceptance.`
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptFixed = async (req: IncomingTripRequest) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await api.acceptFixedTrip(req.tripId);
      setIncomingRequests((prev) => prev.filter((r) => r.tripId !== req.tripId));
      setActiveTrip(res.trip);
      socket.joinTripRoom(res.trip.id);
      setBanner({ kind: "info", text: "Trip accepted! Navigate to pickup point." });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleArrive = async () => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      const res = await api.markDriverArrived(activeTrip.id);
      setActiveTrip(res.trip);
      setBanner({ kind: "info", text: "Rider notified of arrival. Ask for their 4-digit PIN." });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleStartTrip = async () => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      const res = await api.startTrip(activeTrip.id, pickupPinInput.trim() || undefined);
      setActiveTrip(res.trip);
      setPickupPinInput("");
      setBanner({ kind: "info", text: "Trip started! Drive safely to destination." });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteTrip = async () => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      const res = await api.completeTrip(activeTrip.id);
      socket.leaveTripRoom(activeTrip.id);
      setActiveTrip(null);
      setBanner({
        kind: "info",
        text: `Trip completed! Final fare: ${formatNgnFromKobo(res.trip.agreedFareKobo ?? res.trip.proposedFareKobo)} (${res.trip.paymentMethod}).`
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPreArrival = async () => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      await api.cancelTrip(activeTrip.id, "Driver unable to reach pickup");
      socket.leaveTripRoom(activeTrip.id);
      setActiveTrip(null);
      setBanner({ kind: "info", text: "Trip released and auto-redispatched to nearby drivers." });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleSos = () => {
    if (!activeTrip) return;
    const fire = async () => {
      setBusy(true);
      try {
        const res = await api.triggerSos(activeTrip.id, {
          description: "Driver triggered in-app Emergency SOS alert"
        });
        setBanner({
          kind: "err",
          text: `EMERGENCY SOS SENT (Incident #${res.incident.id.slice(0, 8)}). Safety Ops alerted.`
        });
      } catch (err) {
        setBanner({ kind: "err", text: (err as Error).message });
      } finally {
        setBusy(false);
      }
    };
    if (Platform.OS === "web") {
      void fire();
      return;
    }
    Alert.alert("Send Driver Emergency SOS?", "Immediately alerts RYVV Safety Operations.", [
      { text: "Cancel", style: "cancel" },
      { text: "Send SOS", style: "destructive", onPress: () => void fire() }
    ]);
  };

  const statusTone =
    profile?.driver.status === "APPROVED"
      ? "success"
      : profile?.driver.status === "UNDER_REVIEW"
        ? "info"
        : profile?.driver.status === "SUSPENDED" || profile?.driver.status === "DOCS_EXPIRED"
          ? "danger"
          : "warning";

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top Status Header */}
        <View style={styles.topRow}>
          <View>
            <Text style={[styles.title, { color: theme.text.primary }]}>RYVV Driver</Text>
            <Text style={[styles.sub, { color: theme.text.muted }]}>
              {profile?.zone?.name ?? "Lagos Launch Partner"}
            </Text>
          </View>

          <View style={styles.topActions}>
            <View
              style={[
                styles.statusDotPill,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isOnline
                      ? theme.semantic.successText
                      : theme.text.muted
                  }
                ]}
              />
              <Text style={[styles.statusDotLabel, { color: theme.text.primary }]}>
                {isOnline ? "Online" : "Offline"}
              </Text>
            </View>
            <Pressable
              onPress={() => void loadDriverState()}
              accessibilityLabel="Refresh dispatch state"
              style={[
                styles.iconBtn,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <RefreshCw size={16} color={theme.text.secondary} />
            </Pressable>
          </View>
        </View>

        {banner ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor:
                  banner.kind === "err" ? theme.semantic.dangerBg : theme.bg.subtleTint,
                borderColor:
                  banner.kind === "err" ? theme.semantic.dangerBorder : theme.border.brand
              }
            ]}
          >
            <Text
              style={[
                styles.bannerText,
                {
                  color:
                    banner.kind === "err" ? theme.semantic.dangerText : theme.text.brandAccent
                }
              ]}
            >
              {banner.text}
            </Text>
          </View>
        ) : null}

        {/* Onboarding Gate if Driver hasn't registered vehicle yet */}
        {needsOnboarding ? (
          <RyvvCard elevated brandBorder style={styles.gateCard}>
            <AlertTriangle size={24} color={theme.semantic.warningText} />
            <Text style={[styles.gateTitle, { color: theme.text.primary }]}>
              Complete Vehicle & State KYC Onboarding
            </Text>
            <Text style={[styles.gateBody, { color: theme.text.secondary }]}>
              Register your car and upload mandatory Lagos (7 docs) or Abuja (5 docs) compliance
              documents to start accepting rides.
            </Text>
            <RyvvButton label="Start Driver Onboarding" onPress={() => router.push("/(tabs)/kyc")} />
          </RyvvCard>
        ) : (
          <>
            {/* Live Interactive Map Cockpit */}
            <View style={styles.mapFrame}>
              <RyvvInteractiveMap
                height={210}
                showPickupCallout={Boolean(activeTrip)}
                pickup={
                  activeTrip
                    ? {
                        name: activeTrip.pickupAddress,
                        address: activeTrip.pickupAddress,
                        lat: activeTrip.pickupLat,
                        lng: activeTrip.pickupLng
                      }
                    : {
                        name: profile?.zone?.name ?? "Lagos Corridor",
                        address: profile?.zone?.name ?? "Lagos Metropolitan",
                        lat: 6.4478,
                        lng: 3.4723
                      }
                }
                dropoff={
                  activeTrip
                    ? {
                        name: activeTrip.dropoffAddress,
                        address: activeTrip.dropoffAddress,
                        lat: activeTrip.dropoffLat,
                        lng: activeTrip.dropoffLng
                      }
                    : null
                }
              />
            </View>

            {/* Big Online / Offline Dispatch Card */}
            <RyvvCard elevated brandBorder={isOnline} style={styles.onlineCard}>
              <View style={styles.onlineHeader}>
                <View style={{ gap: 4 }}>
                  <RyvvBadge
                    label={profile?.driver.status ?? "PENDING_KYC"}
                    tone={statusTone}
                  />
                  <Text style={[styles.onlineState, { color: theme.text.primary }]}>
                    {isOnline ? "Online & Accepting Trips" : "You Are Offline"}
                  </Text>
                </View>
                <Text style={[styles.ratingText, { color: theme.text.secondary }]}>
                  ★ {Number(profile?.driver.ratingAvg ?? 5).toFixed(2)}
                </Text>
              </View>

              {profile && profile.driver.status !== "APPROVED" ? (
                <RyvvButton
                  label="Check KYC Status"
                  variant="secondary"
                  onPress={() => router.push("/(tabs)/kyc")}
                />
              ) : (
                <RyvvButton
                  label={isOnline ? "Go Offline" : "Go Online Now"}
                  variant={isOnline ? "danger" : "primary"}
                  loading={busy}
                  onPress={() => void handleToggleAvailability()}
                  leftIcon={<Power size={17} color={theme.text.onBrand} />}
                />
              )}
            </RyvvCard>

            {/* ACTIVE TRIP DRIVER FSM CONTROLS */}
            {activeTrip ? (
              <RyvvCard elevated brandBorder style={styles.activeTripCard}>

                <View style={styles.fareRow}>
                  <View>
                    <Text style={[styles.eyebrow, { color: theme.text.muted }]}>
                      AGREED FARE ({activeTrip.paymentMethod})
                    </Text>
                    <Text style={[styles.fareBig, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)}
                    </Text>
                  </View>
                  <RyvvButton
                    label="SOS"
                    variant="danger"
                    onPress={handleSos}
                    leftIcon={<ShieldAlert size={15} color={theme.text.onBrand} />}
                    style={{ minWidth: 92 }}
                  />
                </View>

                {activeTrip.driverNetKobo != null ? (
                  <View
                    style={[
                      styles.breakdownBox,
                      { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                    ]}
                  >
                    <View style={styles.breakdownRow}>
                      <Text style={[styles.breakdownLabel, { color: theme.text.secondary }]}>
                        Gross Fare
                      </Text>
                      <Text style={[styles.breakdownVal, { color: theme.text.primary }]}>
                        {formatNgnFromKobo(
                          activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo
                        )}
                      </Text>
                    </View>
                    <View style={styles.breakdownRow}>
                      <Text style={[styles.breakdownLabel, { color: theme.text.secondary }]}>
                        Platform Commission{" "}
                        {activeTrip.appliedCommissionBps != null
                          ? `(${formatCommissionPercent(activeTrip.appliedCommissionBps)})`
                          : ""}
                      </Text>
                      <Text style={[styles.breakdownVal, { color: theme.semantic.warningText }]}>
                        -{formatNgnFromKobo(activeTrip.platformCommissionKobo ?? 0)}
                      </Text>
                    </View>
                    <View style={styles.breakdownRow}>
                      <Text style={[styles.breakdownLabel, { color: theme.text.secondary }]}>
                        State Levy &amp; Taxes
                      </Text>
                      <Text style={[styles.breakdownVal, { color: theme.text.muted }]}>
                        -{formatNgnFromKobo(activeTrip.stateLevyKobo ?? 0)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.breakdownNetRow,
                        { borderTopColor: theme.border.subtle }
                      ]}
                    >
                      <Text style={[styles.breakdownNetLabel, { color: theme.text.primary }]}>
                        Your Estimated Net
                      </Text>
                      <Text
                        style={[styles.breakdownNetVal, { color: theme.semantic.successText }]}
                      >
                        {formatNgnFromKobo(activeTrip.driverNetKobo)}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {activeTrip.status === "ACCEPTED" ? (
                  <View style={styles.fsmStack}>
                    <RyvvButton
                      label="I've Arrived at Pickup"
                      loading={busy}
                      onPress={() => void handleArrive()}
                      leftIcon={<CheckCircle2 size={17} color={theme.text.onBrand} />}
                    />
                    <RyvvButton
                      label="Cancel & Reassign Trip"
                      variant="ghost"
                      disabled={busy}
                      onPress={() => void handleCancelPreArrival()}
                    />
                  </View>
                ) : null}

                {activeTrip.status === "DRIVER_ARRIVED" ? (
                  <View style={styles.fsmStack}>
                    <View style={styles.pinLabelRow}>
                      <KeyRound size={14} color={theme.brand.primary} />
                      <Text style={[styles.eyebrow, { color: theme.text.secondary }]}>
                        ENTER RIDER&apos;S 4-DIGIT PICKUP PIN
                      </Text>
                    </View>
                    <TextInput
                      value={pickupPinInput}
                      onChangeText={(t) => setPickupPinInput(t.replace(/\D/g, "").slice(0, 4))}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="1234"
                      placeholderTextColor={theme.text.muted}
                      style={[
                        styles.pinInput,
                        {
                          backgroundColor: theme.bg.canvas,
                          borderColor: theme.border.strong,
                          color: theme.text.primary
                        }
                      ]}
                    />
                    <RyvvButton
                      label="Verify PIN & Start Trip"
                      loading={busy}
                      disabled={pickupPinInput.length !== 4}
                      onPress={() => void handleStartTrip()}
                    />
                  </View>
                ) : null}

                {activeTrip.status === "IN_PROGRESS" ? (
                  <RyvvButton
                    label={
                      activeTrip.paymentMethod === "CASH"
                        ? `Complete Trip · Collect ${formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)} Cash`
                        : "Complete Trip & Settle Wallet"
                    }
                    loading={busy}
                    onPress={() => void handleCompleteTrip()}
                  />
                ) : null}
              </RyvvCard>
            ) : null}

            {/* LIVE INCOMING TRIP REQUESTS QUEUE */}
            {!activeTrip ? (
              <View style={styles.queueSection}>
                <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>
                  Incoming Ride Requests ({incomingRequests.length})
                </Text>

                {incomingRequests.length === 0 ? (
                  <RyvvCard style={styles.emptyQueue}>
                    <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>
                      {isOnline ? "Scanning nearby pickup corridors..." : "Go online to receive trips"}
                    </Text>
                    <Text style={[styles.emptySub, { color: theme.text.muted }]}>
                      New inDrive bidding offers and fixed-fare dispatches appear here in real time.
                    </Text>
                  </RyvvCard>
                ) : (
                  incomingRequests.map((req) => (
                    <RyvvCard key={req.tripId} elevated brandBorder style={styles.requestCard}>
                      <View style={styles.reqTop}>
                        <RyvvBadge
                          label={req.pricingMode === "BIDDING" ? "RIDER OFFER" : "FIXED FARE"}
                          tone={req.pricingMode === "BIDDING" ? "brand" : "info"}
                        />
                        <Text style={[styles.reqDist, { color: theme.text.muted }]}>
                          {(req.distanceMeters / 1000).toFixed(1)} km
                        </Text>
                      </View>

                      <Text style={[styles.reqFare, { color: theme.text.primary }]}>
                        {formatNgnFromKobo(req.proposedFareKobo)}
                      </Text>

                      <View style={styles.reqStops}>
                        <Text style={[styles.stopLine, { color: theme.text.primary }]} numberOfLines={1}>
                          From: {req.pickupAddress}
                        </Text>
                        <Text style={[styles.stopLine, { color: theme.text.secondary }]} numberOfLines={1}>
                          To: {req.dropoffAddress}
                        </Text>
                      </View>

                      {req.earningsBreakdown ? (
                        <View
                          style={[
                            styles.breakdownBox,
                            { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                          ]}
                        >
                          <View style={styles.breakdownRow}>
                            <Text style={[styles.breakdownLabel, { color: theme.text.secondary }]}>
                              Commission ({formatCommissionPercent(req.earningsBreakdown.commissionBps)}
                              {req.earningsBreakdown.commissionSource !== "STANDARD"
                                ? ` · ${req.earningsBreakdown.commissionSource}`
                                : ""}
                              )
                            </Text>
                            <Text
                              style={[styles.breakdownVal, { color: theme.semantic.warningText }]}
                            >
                              -{formatNgnFromKobo(req.earningsBreakdown.platformCommissionKobo)}
                            </Text>
                          </View>
                          <View style={styles.breakdownRow}>
                            <Text style={[styles.breakdownLabel, { color: theme.text.secondary }]}>
                              State Levy / Taxes
                            </Text>
                            <Text style={[styles.breakdownVal, { color: theme.text.muted }]}>
                              -{formatNgnFromKobo(req.earningsBreakdown.stateLevyKobo)}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.breakdownNetRow,
                              { borderTopColor: theme.border.subtle }
                            ]}
                          >
                            <Text style={[styles.breakdownNetLabel, { color: theme.text.primary }]}>
                              Estimated Net Earnings
                            </Text>
                            <Text
                              style={[
                                styles.breakdownNetVal,
                                { color: theme.semantic.successText }
                              ]}
                            >
                              {formatNgnFromKobo(req.earningsBreakdown.driverNetKobo)}
                            </Text>
                          </View>
                        </View>
                      ) : null}

                      {req.pricingMode === "BIDDING" ? (
                        <View style={styles.counterBlock}>
                          <RyvvButton
                            label={`Accept ${formatNgnFromKobo(req.proposedFareKobo)}`}
                            loading={busy}
                            onPress={() => void handleSendOffer(req, 0)}
                          />
                          <View style={styles.counterChips}>
                            {COUNTER_DELTAS_KOBO.slice(1).map((delta) => (
                              <Pressable
                                key={delta}
                                disabled={busy}
                                onPress={() => void handleSendOffer(req, delta)}
                                style={[
                                  styles.counterChip,
                                  {
                                    backgroundColor: theme.bg.canvas,
                                    borderColor: theme.border.strong
                                  }
                                ]}
                              >
                                <Text style={[styles.counterChipText, { color: theme.text.primary }]}>
                                  {formatNgnFromKobo(req.proposedFareKobo + delta)}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ) : (
                        <RyvvButton
                          label={`Accept Trip · ${formatNgnFromKobo(req.proposedFareKobo)}`}
                          loading={busy}
                          onPress={() => void handleAcceptFixed(req)}
                        />
                      )}
                    </RyvvCard>
                  ))
                )}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <BackgroundLocationDisclosure
        visible={showDisclosure}
        onAgree={() => void executeGoOnline()}
        onDecline={() => setShowDisclosure(false)}
      />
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
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusDotPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusDotLabel: { fontSize: 12, fontWeight: "700" },
  mapFrame: {
    borderRadius: RYVV_RADII.container,
    overflow: "hidden"
  },
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  sub: { fontSize: 12, fontWeight: "500", marginTop: 2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  banner: {
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  bannerText: { fontSize: 12, fontWeight: "600", lineHeight: 17 },
  gateCard: { borderRadius: RYVV_RADII.container, gap: 12 },
  gateTitle: { fontSize: 18, fontWeight: "800" },
  gateBody: { fontSize: 13, lineHeight: 19 },
  onlineCard: { borderRadius: RYVV_RADII.container, gap: 14 },
  onlineHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  onlineState: { fontSize: 19, fontWeight: "800", marginTop: 4 },
  ratingText: { fontSize: 15, fontWeight: "800" },
  activeTripCard: { borderRadius: RYVV_RADII.container, gap: 14 },
  fareRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  fareBig: { fontSize: 26, fontWeight: "900", marginTop: 2 },
  fsmStack: { gap: 10 },
  pinLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  pinInput: {
    minHeight: 54,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 12,
    textAlign: "center"
  },
  queueSection: { gap: 10 },
  sectionTitle: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },
  emptyQueue: { gap: 6, alignItems: "center", paddingVertical: 22 },
  emptyTitle: { fontSize: 15, fontWeight: "800" },
  emptySub: { fontSize: 12, textAlign: "center", lineHeight: 18 },
  requestCard: { borderRadius: RYVV_RADII.container, gap: 10 },
  reqTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  reqDist: { fontSize: 12, fontWeight: "700" },
  reqFare: { fontSize: 26, fontWeight: "900" },
  reqStops: { gap: 4 },
  stopLine: { fontSize: 13, fontWeight: "600" },
  counterBlock: { gap: 8, marginTop: 4 },
  counterChips: { flexDirection: "row", gap: 8 },
  counterChip: {
    flex: 1,
    minHeight: 42,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  counterChipText: { fontSize: 13, fontWeight: "800" },
  breakdownBox: {
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    padding: 12,
    gap: 6
  },
  breakdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  breakdownLabel: { fontSize: 12, fontWeight: "500" },
  breakdownVal: { fontSize: 12, fontWeight: "700" },
  breakdownNetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 2
  },
  breakdownNetLabel: { fontSize: 13, fontWeight: "800" },
  breakdownNetVal: { fontSize: 15, fontWeight: "900" }
});
