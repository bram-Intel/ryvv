import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import {
  ArrowLeft,
  Banknote,
  Clock,
  CreditCard,
  MapPin,
  Minus,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  X
} from "lucide-react-native";
import {
  formatNgnFromKobo,
  haversineDistanceMeters,
  type TripOfferPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  getCityLandmarks,
  RyvvButton,
  RyvvInteractiveMap,
  useRyvvAuth,
  useRyvvTheme,
  type CachedPlaceResult,
  type CategoryFareEstimate,
  type MapStopPoint,
  type PresetLandmark,
  type TripEstimateResponse,
  type TripRecord
} from "@ryvv/mobile-core";
import { getFleetIconForCode } from "../src/assets";

const BID_STEP_KOBO = 20_000;

export default function RiderMapBookingScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket, socketConnected } = useRyvvAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ city?: string; destId?: string }>();

  const citySlug: "lagos" | "abuja" = params.city === "abuja" ? "abuja" : "lagos";
  const cityLandmarks = useMemo(() => getCityLandmarks(citySlug), [citySlug]);

  const initialDest = useMemo(() => {
    if (params.destId) {
      const found = cityLandmarks.find((l) => l.id === params.destId);
      if (found) return found;
    }
    return cityLandmarks[1]!;
  }, [cityLandmarks, params.destId]);

  const [pickup, setPickup] = useState<MapStopPoint>(() => cityLandmarks[0]!);
  const [dropoff, setDropoff] = useState<MapStopPoint>(() => initialDest);

  const [estimate, setEstimate] = useState<TripEstimateResponse | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [proposedFareKobo, setProposedFareKobo] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD">("CASH");

  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [incomingOffers, setIncomingOffers] = useState<TripOfferPayload[]>([]);
  const [driverLocation, setDriverLocation] = useState<{ lat: number; lng: number } | null>(null);

  const [pickerTarget, setPickerTarget] = useState<"pickup" | "dropoff" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [cachedResults, setCachedResults] = useState<CachedPlaceResult[]>([]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "info" | "err"; text: string } | null>(null);

  const syncActiveTrip = useCallback(async () => {
    try {
      const res = await api.getActiveTrip();
      setActiveTrip(res.activeTrip);
      setDriverLocation(res.driverLocation);
      if (res.activeTrip) {
        socket.joinTripRoom(res.activeTrip.id);
        setIncomingOffers(
          res.offers.map((o) => ({
            offerId: o.id,
            tripId: o.tripId,
            driverId: o.driverId,
            driverName: "Verified RYVV Driver",
            driverRating: 4.9,
            vehicleSummary: "Inspected RYVV Sedan",
            offeredFareKobo: o.offeredFareKobo,
            etaSeconds: o.etaSeconds,
            status: "PENDING",
            expiresAtIso: o.expiresAt
          }))
        );
      } else {
        setIncomingOffers([]);
      }
    } catch {
      // ignore offline
    }
  }, [api, socket]);

  useEffect(() => {
    void syncActiveTrip();
  }, [syncActiveTrip, socketConnected]);

  // Live Socket.IO offer + state + GPS updates
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;

    const onOfferReceived = (payload: TripOfferPayload) => {
      setIncomingOffers((prev) => [payload, ...prev.filter((i) => i.offerId !== payload.offerId)]);
    };
    const onOfferExpired = ({ offerId }: { tripId: string; offerId: string }) => {
      setIncomingOffers((prev) => prev.filter((i) => i.offerId !== offerId));
    };
    const onTripState = (payload: TripStateUpdatePayload) => {
      setActiveTrip((prev) =>
        prev && prev.id === payload.tripId
          ? {
              ...prev,
              status: payload.status,
              version: payload.version,
              agreedFareKobo: payload.agreedFareKobo,
              driverId: payload.driverId,
              pickupPin: payload.pickupPin ?? prev.pickupPin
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
        void syncActiveTrip();
      }
    };
    const onDriverLocation = (payload: { location: { lat: number; lng: number } }) => {
      setDriverLocation(payload.location);
    };

    raw.on("trip:offer:received", onOfferReceived);
    raw.on("trip:offer:expired", onOfferExpired);
    raw.on("trip:state:updated", onTripState);
    raw.on("trip:driver:location", onDriverLocation);

    return () => {
      raw.off("trip:offer:received", onOfferReceived);
      raw.off("trip:offer:expired", onOfferExpired);
      raw.off("trip:state:updated", onTripState);
      raw.off("trip:driver:location", onDriverLocation);
    };
  }, [socket, socketConnected, syncActiveTrip]);

  // Live fare estimate
  useEffect(() => {
    let active = true;
    void api
      .estimateFares({ lat: pickup.lat, lng: pickup.lng }, { lat: dropoff.lat, lng: dropoff.lng })
      .then((res) => {
        if (!active) return;
        const sorted = [...res.estimates].sort(
          (a, b) => a.recommendedFareKobo - b.recommendedFareKobo
        );
        setEstimate({ ...res, estimates: sorted });
        const first = sorted[0];
        if (first) {
          setSelectedCategoryId((prev) =>
            sorted.some((c) => c.categoryId === prev) ? prev : first.categoryId
          );
          setProposedFareKobo(first.recommendedFareKobo);
        }
      })
      .catch((err) => {
        if (active) setNotice({ kind: "err", text: (err as Error).message });
      });
    return () => {
      active = false;
    };
  }, [api, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  // Cached landmark search via PostGIS pg_trgm
  useEffect(() => {
    if (!pickerTarget || searchQuery.trim().length < 2) {
      setCachedResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void api
        .searchPlaces(searchQuery.trim(), estimate?.zone.id)
        .then((res) => setCachedResults(res.places))
        .catch(() => setCachedResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [api, pickerTarget, searchQuery, estimate?.zone.id]);

  const selectedTier: CategoryFareEstimate | undefined = useMemo(
    () =>
      estimate?.estimates.find((e) => e.categoryId === selectedCategoryId) ??
      estimate?.estimates[0],
    [estimate, selectedCategoryId]
  );

  const handleRecenterGps = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const resolved = await api
        .resolveZone(pos.coords.latitude, pos.coords.longitude)
        .catch(() => null);
      if (resolved?.supported) {
        setPickup({
          name: "Current location",
          address: `${resolved.zone.name} (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude
        });
      }
    } catch {
      // ignore gps unavailable
    }
  };

  const handleRequestRide = async () => {
    if (!selectedTier) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.createTrip({
        serviceType: "RIDE",
        vehicleCategoryId: selectedTier.categoryId,
        pickup: { lat: pickup.lat, lng: pickup.lng, address: pickup.address },
        dropoff: { lat: dropoff.lat, lng: dropoff.lng, address: dropoff.address },
        paymentMethod,
        proposedFareKobo: selectedTier.pricingMode === "BIDDING" ? proposedFareKobo : undefined
      });
      setActiveTrip(res.trip);
      socket.joinTripRoom(res.trip.id);
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOffer = async (offer: TripOfferPayload) => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      const res = await api.acceptTripOffer(activeTrip.id, offer.offerId);
      setActiveTrip(res.trip);
      setIncomingOffers([]);
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelTrip = async () => {
    if (!activeTrip) return;
    setBusy(true);
    try {
      await api.cancelTrip(activeTrip.id, "Cancelled by rider");
      socket.leaveTripRoom(activeTrip.id);
      setActiveTrip(null);
      setIncomingOffers([]);
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleShareTrip = async () => {
    if (!activeTrip) return;
    const url = `https://ryvv.net/track/${activeTrip.id}`;
    await Share.share({
      title: "Live RYVV Trip",
      url,
      message: `Track my RYVV ride to ${activeTrip.dropoffAddress}: ${url}`
    }).catch(() => undefined);
  };

  const handlePayWithPaystack = async () => {
    if (!activeTrip) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.initializeDirectTripPaystack(activeTrip.id);
      const url = res.transaction.authorizationUrl;
      setNotice({
        kind: "info",
        text: `Paystack checkout ready (${formatNgnFromKobo(res.breakdown.totalPayableKobo)} incl. ${formatNgnFromKobo(res.breakdown.riderBookingFeeKobo)} booking fee).`
      });
      if (url) {
        await Linking.openURL(url).catch(() => undefined);
      }
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleSos = () => {
    if (!activeTrip) return;
    const send = async () => {
      setBusy(true);
      try {
        const res = await api.triggerSos(activeTrip.id, {
          description: "Rider triggered in-app Emergency SOS",
          lat: driverLocation?.lat ?? activeTrip.pickupLat,
          lng: driverLocation?.lng ?? activeTrip.pickupLng
        });
        setNotice({
          kind: "err",
          text: `Emergency SOS sent (Ref #${res.incident.id.slice(0, 8)}). RYVV Safety Ops notified.`
        });
      } finally {
        setBusy(false);
      }
    };
    if (Platform.OS === "web") {
      void send();
      return;
    }
    Alert.alert("Trigger Emergency SOS?", "Immediately alerts RYVV Safety Operations.", [
      { text: "Cancel", style: "cancel" },
      { text: "Send SOS", style: "destructive", onPress: () => void send() }
    ]);
  };

  const applyStop = (stop: MapStopPoint) => {
    if (pickerTarget === "pickup") setPickup(stop);
    if (pickerTarget === "dropoff") setDropoff(stop);
    setPickerTarget(null);
    setSearchQuery("");
  };

  const isBidding = selectedTier?.pricingMode === "BIDDING";
  const digitalBookingFeeKobo = estimate?.zone.digitalBookingFeeKobo ?? 15_000;
  const activeBaseFareKobo = selectedTier
    ? isBidding
      ? proposedFareKobo
      : selectedTier.recommendedFareKobo
    : 0;
  const totalWithFeeKobo =
    paymentMethod === "CARD" ? activeBaseFareKobo + digitalBookingFeeKobo : activeBaseFareKobo;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }]}>
      {/* Upper Full-Bleed Interactive Map */}
      <View style={styles.mapStage}>
        <RyvvInteractiveMap
          pickup={
            activeTrip
              ? {
                  name: activeTrip.pickupAddress,
                  address: activeTrip.pickupAddress,
                  lat: activeTrip.pickupLat,
                  lng: activeTrip.pickupLng
                }
              : pickup
          }
          dropoff={
            activeTrip
              ? {
                  name: activeTrip.dropoffAddress,
                  address: activeTrip.dropoffAddress,
                  lat: activeTrip.dropoffLat,
                  lng: activeTrip.dropoffLng
                }
              : dropoff
          }
          driverCoords={driverLocation}
          showPickupCallout={!activeTrip}
          onPressPickupCallout={() => setPickerTarget("pickup")}
          onPressRecenter={() => void handleRecenterGps()}
          topLeftSlot={
            <SafeAreaView edges={["top"]}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back to home"
                style={[
                  styles.backFab,
                  {
                    backgroundColor: isDark ? "rgba(10, 18, 36, 0.94)" : "#FFFFFF",
                    borderColor: theme.border.subtle
                  }
                ]}
              >
                <ArrowLeft size={20} color={theme.text.primary} />
              </Pressable>
            </SafeAreaView>
          }
        />
      </View>

      {/* Bottom Interactive Sheet (inDrive-inspired clean layered UX) */}
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: theme.bg.surfaceElevated,
            borderTopColor: theme.border.subtle
          }
        ]}
      >
        <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />

        <ScrollView
          contentContainerStyle={styles.sheetScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {notice ? (
            <View
              style={[
                styles.noticeBox,
                {
                  backgroundColor:
                    notice.kind === "err" ? theme.semantic.dangerBg : theme.bg.subtleTint,
                  borderColor:
                    notice.kind === "err" ? theme.semantic.dangerBorder : theme.border.brand
                }
              ]}
            >
              <Text
                style={[
                  styles.noticeText,
                  {
                    color:
                      notice.kind === "err" ? theme.semantic.dangerText : theme.text.brandAccent
                  }
                ]}
              >
                {notice.text}
              </Text>
            </View>
          ) : null}

          {activeTrip ? (
            <View style={styles.activeBody}>
              <View style={styles.activeTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.activeHeading, { color: theme.text.primary }]}>
                    {activeTrip.status === "BIDDING_OPEN" && "Waiting for driver offers"}
                    {(activeTrip.status === "REQUESTED" ||
                      activeTrip.status === "DISPATCHING" ||
                      activeTrip.status === "REDISPATCHING") &&
                      "Finding a driver nearby"}
                    {activeTrip.status === "ACCEPTED" && "Driver is on the way"}
                    {activeTrip.status === "DRIVER_ARRIVED" && "Your driver has arrived"}
                    {activeTrip.status === "IN_PROGRESS" && "On trip to destination"}
                  </Text>
                  <Text style={[styles.activeRoute, { color: theme.text.muted }]} numberOfLines={1}>
                    {activeTrip.dropoffAddress}
                  </Text>
                </View>
                <Text style={[styles.activeFare, { color: theme.text.primary }]}>
                  {formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)}
                </Text>
              </View>

              {activeTrip.pickupPin &&
              (activeTrip.status === "ACCEPTED" || activeTrip.status === "DRIVER_ARRIVED") ? (
                <View
                  style={[
                    styles.pinRow,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pinTitle, { color: theme.text.primary }]}>
                      Pickup security PIN
                    </Text>
                    <Text style={[styles.pinHint, { color: theme.text.muted }]}>
                      Share with your driver when boarding
                    </Text>
                  </View>
                  <Text style={[styles.pinDigits, { color: theme.brand.primary }]}>
                    {activeTrip.pickupPin}
                  </Text>
                </View>
              ) : null}

              {activeTrip.status === "BIDDING_OPEN" ? (
                <View style={styles.offersList}>
                  {incomingOffers.length === 0 ? (
                    <Text style={[styles.waitingText, { color: theme.text.muted }]}>
                      Nearby verified drivers are viewing your{" "}
                      {formatNgnFromKobo(activeTrip.proposedFareKobo)} offer.
                    </Text>
                  ) : (
                    incomingOffers.map((offer) => (
                      <View
                        key={offer.offerId}
                        style={[
                          styles.offerCard,
                          { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.offerName, { color: theme.text.primary }]}>
                            {offer.driverName} · ★ {offer.driverRating.toFixed(1)}
                          </Text>
                          <Text style={[styles.offerMeta, { color: theme.text.muted }]}>
                            {offer.vehicleSummary} · ~
                            {Math.max(1, Math.round(offer.etaSeconds / 60))} min
                          </Text>
                        </View>
                        <View style={styles.offerAction}>
                          <Text style={[styles.offerFare, { color: theme.text.primary }]}>
                            {formatNgnFromKobo(offer.offeredFareKobo)}
                          </Text>
                          <RyvvButton
                            label="Accept"
                            loading={busy}
                            onPress={() => void handleAcceptOffer(offer)}
                            style={styles.miniAccept}
                          />
                        </View>
                      </View>
                    ))
                  )}
                </View>
              ) : null}

              <View style={styles.tripButtons}>
                <RyvvButton
                  label="Share trip"
                  variant="secondary"
                  onPress={() => void handleShareTrip()}
                  leftIcon={<Share2 size={15} color={theme.text.primary} />}
                  style={{ flex: 1 }}
                />
                <RyvvButton
                  label="SOS"
                  variant="danger"
                  onPress={handleSos}
                  leftIcon={<ShieldAlert size={15} color="#FFFFFF" />}
                  style={{ minWidth: 92 }}
                />
              </View>

              {activeTrip.paymentMethod === "CARD" &&
              (activeTrip.status === "ACCEPTED" ||
                activeTrip.status === "DRIVER_ARRIVED" ||
                activeTrip.status === "IN_PROGRESS") ? (
                <RyvvButton
                  label={`Pay with Paystack · ${formatNgnFromKobo(
                    (activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo) +
                      (activeTrip.riderBookingFeeKobo ?? 0)
                  )}`}
                  loading={busy}
                  onPress={() => void handlePayWithPaystack()}
                  leftIcon={<CreditCard size={15} color="#FFFFFF" />}
                />
              ) : null}

              {activeTrip.status !== "IN_PROGRESS" ? (
                <RyvvButton
                  label="Cancel request"
                  variant="ghost"
                  disabled={busy}
                  onPress={() => void handleCancelTrip()}
                />
              ) : null}
            </View>
          ) : (
            <>
              {/* Horizontal 3D Car Tier Strip (matching Screenshot 1) */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tierStrip}
              >
                {(estimate?.estimates ?? []).map((tier) => {
                  const active = tier.categoryId === selectedTier?.categoryId;
                  return (
                    <Pressable
                      key={tier.categoryId}
                      onPress={() => {
                        setSelectedCategoryId(tier.categoryId);
                        setProposedFareKobo(tier.recommendedFareKobo);
                      }}
                      style={[
                        styles.tierTile,
                        {
                          backgroundColor: active ? theme.bg.subtleTint : theme.bg.surface,
                          borderColor: active ? theme.brand.primary : theme.border.subtle
                        }
                      ]}
                    >
                      <Image
                        source={getFleetIconForCode(tier.code)}
                        style={styles.tierThumb}
                        resizeMode="contain"
                      />
                      <Text
                        style={[
                          styles.tierLabel,
                          { color: active ? theme.text.brandAccent : theme.text.primary }
                        ]}
                      >
                        {tier.name.replace(/^RYVV\s+/i, "")}
                      </Text>
                      <Text style={[styles.tierFare, { color: theme.text.primary }]}>
                        {formatNgnFromKobo(tier.recommendedFareKobo)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Calm "Where to & for how much?" Destination Field */}
              <Pressable
                onPress={() => setPickerTarget("dropoff")}
                style={[
                  styles.whereInput,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Search size={19} color={theme.text.secondary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.whereLabel, { color: theme.text.muted }]}>
                    {isBidding ? "Where to & for how much?" : "Destination"}
                  </Text>
                  <Text style={[styles.whereValue, { color: theme.text.primary }]} numberOfLines={1}>
                    {dropoff.name}
                  </Text>
                </View>
                {estimate ? (
                  <Text style={[styles.distPill, { color: theme.text.muted }]}>
                    {(estimate.route.distanceMeters / 1000).toFixed(1)} km
                  </Text>
                ) : null}
              </Pressable>

              {/* Compact Fair Offer Stepper (Bidding mode) + Payment Toggle */}
              <View style={styles.controlsRow}>
                {isBidding && selectedTier ? (
                  <View
                    style={[
                      styles.offerStepper,
                      { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                    ]}
                  >
                    <Pressable
                      onPress={() =>
                        setProposedFareKobo((p) =>
                          Math.max(selectedTier.minBidFareKobo, p - BID_STEP_KOBO)
                        )
                      }
                      style={[styles.stepCircle, { backgroundColor: theme.bg.canvas }]}
                      accessibilityLabel="Decrease offer"
                    >
                      <Minus size={16} color={theme.text.primary} />
                    </Pressable>

                    <View style={styles.offerMid}>
                      <Text style={[styles.offerCaption, { color: theme.text.muted }]}>Offer</Text>
                      <Text style={[styles.offerNum, { color: theme.text.primary }]}>
                        {formatNgnFromKobo(proposedFareKobo)}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => setProposedFareKobo((p) => p + BID_STEP_KOBO)}
                      style={[styles.stepCircle, { backgroundColor: theme.brand.primary }]}
                      accessibilityLabel="Increase offer"
                    >
                      <Plus size={16} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => setPaymentMethod((m) => (m === "CASH" ? "CARD" : "CASH"))}
                  style={[
                    styles.payChip,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  {paymentMethod === "CASH" ? (
                    <Banknote size={17} color={theme.brand.primary} />
                  ) : (
                    <CreditCard size={17} color={theme.brand.primary} />
                  )}
                  <Text style={[styles.payChipText, { color: theme.text.primary }]}>
                    {paymentMethod === "CASH" ? "Cash" : "Paystack"}
                  </Text>
                </Pressable>
              </View>

              {paymentMethod === "CARD" && selectedTier ? (
                <Text style={[styles.feeHint, { color: theme.text.muted }]}>
                  Includes transparent {formatNgnFromKobo(digitalBookingFeeKobo)} digital booking
                  fee (driver receives full fare share).
                </Text>
              ) : null}

              {/* Primary CTA */}
              <RyvvButton
                label={
                  selectedTier
                    ? isBidding
                      ? `Find a driver · ${formatNgnFromKobo(totalWithFeeKobo)}`
                      : `Book ${selectedTier.name} · ${formatNgnFromKobo(totalWithFeeKobo)}`
                    : "Calculating route..."
                }
                loading={busy}
                disabled={!selectedTier}
                onPress={() => void handleRequestRide()}
              />
            </>
          )}
        </ScrollView>
      </View>

      {/* Clean Destination / Pickup Search Modal */}
      <Modal
        visible={pickerTarget !== null}
        animationType="slide"
        onRequestClose={() => setPickerTarget(null)}
      >
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: theme.bg.canvas }]}>
          <View style={[styles.modalTop, { borderBottomColor: theme.border.subtle }]}>
            <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
              {pickerTarget === "pickup" ? "Pickup point" : "Where to?"}
            </Text>
            <Pressable
              onPress={() => setPickerTarget(null)}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <View style={styles.searchPad}>
            <View
              style={[
                styles.searchField,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.strong }
              ]}
            >
              <Search size={18} color={theme.text.muted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search street, estate, or landmark..."
                placeholderTextColor={theme.text.muted}
                autoFocus
                style={[styles.searchInput, { color: theme.text.primary }]}
              />
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalList}>
            {cachedResults.map((place) => (
              <Pressable
                key={place.id}
                onPress={() =>
                  applyStop({
                    name: place.name,
                    address: place.address,
                    lat: place.lat,
                    lng: place.lng
                  })
                }
                style={[styles.stopRow, { borderBottomColor: theme.border.subtle }]}
              >
                <MapPin size={18} color={theme.brand.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stopTitle, { color: theme.text.primary }]}>
                    {place.name}
                  </Text>
                  <Text style={[styles.stopSub, { color: theme.text.muted }]}>
                    {place.address}
                  </Text>
                </View>
              </Pressable>
            ))}

            {cityLandmarks.map((lm: PresetLandmark) => {
              const distKm = (
                haversineDistanceMeters(
                  { lat: pickup.lat, lng: pickup.lng },
                  { lat: lm.lat, lng: lm.lng }
                ) / 1000
              ).toFixed(1);
              return (
                <Pressable
                  key={lm.id}
                  onPress={() => applyStop(lm)}
                  style={[styles.stopRow, { borderBottomColor: theme.border.subtle }]}
                >
                  <Clock size={18} color={theme.text.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.stopTitle, { color: theme.text.primary }]}>{lm.name}</Text>
                    <Text style={[styles.stopSub, { color: theme.text.muted }]} numberOfLines={1}>
                      {lm.address}
                    </Text>
                  </View>
                  <Text style={[styles.distTag, { color: theme.text.muted }]}>{distKm} km</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  mapStage: { flex: 1, minHeight: 240 },
  backFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#040814",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  },
  sheet: {
    borderTopLeftRadius: RYVV_RADII.container,
    borderTopRightRadius: RYVV_RADII.container,
    borderTopWidth: 1,
    paddingTop: 10,
    maxHeight: "60%",
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 10
  },
  sheetScroll: {
    paddingHorizontal: 18,
    paddingBottom: 24,
    gap: 12
  },
  noticeBox: {
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  noticeText: { fontSize: 12, fontWeight: "600" },
  tierStrip: { gap: 10, paddingVertical: 2 },
  tierTile: {
    width: 108,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1.5,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 3
  },
  tierThumb: { width: 56, height: 38 },
  tierLabel: { fontSize: 13, fontWeight: "800" },
  tierFare: { fontSize: 13, fontWeight: "700" },
  whereInput: {
    minHeight: 56,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  whereLabel: { fontSize: 11, fontWeight: "600" },
  whereValue: { fontSize: 15, fontWeight: "800", marginTop: 1 },
  distPill: { fontSize: 12, fontWeight: "700" },
  controlsRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  offerStepper: {
    flex: 1,
    minHeight: 52,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  stepCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  offerMid: { alignItems: "center" },
  offerCaption: { fontSize: 11, fontWeight: "600" },
  offerNum: { fontSize: 16, fontWeight: "800" },
  payChip: {
    minHeight: 52,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 7
  },
  payChipText: { fontSize: 14, fontWeight: "700" },
  feeHint: { fontSize: 11, fontWeight: "500", textAlign: "center" },
  activeBody: { gap: 12 },
  activeTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  activeHeading: { fontSize: 19, fontWeight: "800" },
  activeRoute: { fontSize: 13, marginTop: 2 },
  activeFare: { fontSize: 20, fontWeight: "900" },
  pinRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 13,
    gap: 12
  },
  pinTitle: { fontSize: 13, fontWeight: "800" },
  pinHint: { fontSize: 12, marginTop: 2 },
  pinDigits: { fontSize: 24, fontWeight: "900", letterSpacing: 4 },
  offersList: { gap: 8 },
  waitingText: { fontSize: 13, lineHeight: 19 },
  offerCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 12,
    gap: 10
  },
  offerName: { fontSize: 14, fontWeight: "800" },
  offerMeta: { fontSize: 12, marginTop: 2 },
  offerAction: { alignItems: "flex-end", gap: 6 },
  offerFare: { fontSize: 16, fontWeight: "800" },
  miniAccept: { minHeight: 36, paddingHorizontal: 14, paddingVertical: 6 },
  tripButtons: { flexDirection: "row", gap: 10 },
  modalSafe: { flex: 1 },
  modalTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  modalTitle: { fontSize: 19, fontWeight: "800" },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center"
  },
  searchPad: { padding: 16, paddingBottom: 8 },
  searchField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    minHeight: 50
  },
  searchInput: { flex: 1, fontSize: 15, fontWeight: "600" },
  modalList: { paddingHorizontal: 18, paddingBottom: 28 },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  stopTitle: { fontSize: 15, fontWeight: "700" },
  stopSub: { fontSize: 12, marginTop: 2 },
  distTag: { fontSize: 13, fontWeight: "600" }
});
