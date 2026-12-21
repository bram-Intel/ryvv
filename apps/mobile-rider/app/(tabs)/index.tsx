import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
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
import * as Location from "expo-location";
import {
  ArrowUpDown,
  Banknote,
  Crosshair,
  MapPin,
  Minus,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  Wallet as WalletIcon,
  X
} from "lucide-react-native";
import {
  formatNgnFromKobo,
  type TripOfferPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  getCityLandmarks,
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  RyvvCityMapPreview,
  useRyvvAuth,
  useRyvvTheme,
  type CachedPlaceResult,
  type CategoryFareEstimate,
  type PresetLandmark,
  type TripEstimateResponse,
  type TripRecord
} from "@ryvv/mobile-core";
import { getFleetIconForCode } from "../../src/assets";

interface SelectedStop {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

const BID_STEP_KOBO = 20_000; // ₦200 steps

export default function RiderHomeScreen() {
  const { theme } = useRyvvTheme();
  const { api, socket, socketConnected } = useRyvvAuth();

  const [citySlug, setCitySlug] = useState<"lagos" | "abuja">("lagos");
  const cityLandmarks = useMemo(() => getCityLandmarks(citySlug), [citySlug]);

  const [pickup, setPickup] = useState<SelectedStop>(() => cityLandmarks[0]!);
  const [dropoff, setDropoff] = useState<SelectedStop>(() => cityLandmarks[1]!);

  const [estimate, setEstimate] = useState<TripEstimateResponse | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [proposedFareKobo, setProposedFareKobo] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "WALLET">("CASH");

  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [incomingOffers, setIncomingOffers] = useState<TripOfferPayload[]>([]);
  const [driverLocation, setDriverLocation] = useState<{ lat: number; lng: number } | null>(null);

  const [pickerTarget, setPickerTarget] = useState<"pickup" | "dropoff" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [cachedResults, setCachedResults] = useState<CachedPlaceResult[]>([]);

  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [banner, setBanner] = useState<{ kind: "info" | "err"; text: string } | null>(null);

  // Switch default route when toggling between Lagos & Abuja
  const handleSelectCity = (nextCity: "lagos" | "abuja") => {
    setCitySlug(nextCity);
    const list = getCityLandmarks(nextCity);
    if (list[0]) setPickup(list[0]);
    if (list[1]) setDropoff(list[1]);
  };

  // Reconcile active trip on mount & whenever Socket.IO reconnects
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
      // Offline — keep local state until reconnect
    }
  }, [api, socket]);

  useEffect(() => {
    void syncActiveTrip();
  }, [syncActiveTrip, socketConnected]);

  // Listen to real-time Socket.IO trip offers, FSM updates & live driver GPS
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;

    const onOfferReceived = (payload: TripOfferPayload) => {
      setIncomingOffers((prev) => {
        const filtered = prev.filter((item) => item.offerId !== payload.offerId);
        return [payload, ...filtered];
      });
    };

    const onOfferExpired = ({ offerId }: { tripId: string; offerId: string }) => {
      setIncomingOffers((prev) => prev.filter((item) => item.offerId !== offerId));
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
        setBanner({ kind: "info", text: `Trip update: ${payload.status.replace(/_/g, " ")}.` });
        void syncActiveTrip();
      }
    };

    const onDriverLocation = (payload: {
      tripId: string;
      location: { lat: number; lng: number };
    }) => {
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

  // Live fare estimate whenever pickup/dropoff changes
  useEffect(() => {
    let active = true;
    void api
      .estimateFares(
        { lat: pickup.lat, lng: pickup.lng },
        { lat: dropoff.lat, lng: dropoff.lng }
      )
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
        setBanner(null);
      })
      .catch((err) => {
        if (active) setBanner({ kind: "err", text: (err as Error).message });
      });
    return () => {
      active = false;
    };
  }, [api, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng]);

  // Landmark search via free PostgreSQL pg_trgm cache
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

  const handleSelectTier = (tier: CategoryFareEstimate) => {
    setSelectedCategoryId(tier.categoryId);
    setProposedFareKobo(tier.recommendedFareKobo);
  };

  // Foreground-only location detection (Apple & Google Play compliant)
  const handleUseCurrentGps = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setBanner({
          kind: "err",
          text: "Location permission denied. Choose a Lagos or Abuja landmark manually."
        });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });
      const resolved = await api
        .resolveZone(pos.coords.latitude, pos.coords.longitude)
        .catch(() => null);
      if (!resolved?.supported) {
        setBanner({
          kind: "info",
          text: "Your GPS is outside Lagos/Abuja launch zones — keeping selected landmark."
        });
        return;
      }
      setPickup({
        name: "Current Location",
        address: `${resolved.zone.name} (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      });
    } catch {
      setBanner({ kind: "err", text: "Unable to read GPS right now. Pick a landmark below." });
    } finally {
      setLocating(false);
    }
  };

  const handleRequestRide = async () => {
    if (!selectedTier) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await api.createTrip({
        serviceType: "RIDE",
        vehicleCategoryId: selectedTier.categoryId,
        pickup: { lat: pickup.lat, lng: pickup.lng, address: pickup.address },
        dropoff: { lat: dropoff.lat, lng: dropoff.lng, address: dropoff.address },
        paymentMethod,
        proposedFareKobo:
          selectedTier.pricingMode === "BIDDING" ? proposedFareKobo : undefined
      });
      setActiveTrip(res.trip);
      socket.joinTripRoom(res.trip.id);
      setBanner({
        kind: "info",
        text:
          res.trip.pricingMode === "BIDDING"
            ? `Broadcasted your ${formatNgnFromKobo(res.trip.proposedFareKobo)} offer to ${res.dispatchedDriverIds.length} nearby drivers.`
            : `Searching ${res.dispatchedDriverIds.length} verified drivers at ${formatNgnFromKobo(res.trip.proposedFareKobo)}.`
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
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
      setBanner({
        kind: "info",
        text: `Matched! Share pickup PIN ${res.trip.pickupPin ?? "----"} only when seated.`
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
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
      setBanner({
        kind: "info",
        text:
          activeTrip.paymentMethod === "WALLET"
            ? "Trip cancelled. Wallet escrow refunded instantaneously."
            : "Trip cancelled."
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleShareWhatsAppTrip = async () => {
    if (!activeTrip) return;
    const trackUrl = `https://ryvv.net/track/${activeTrip.id}`;
    const message = `Track my live RYVV ride from ${activeTrip.pickupAddress} to ${activeTrip.dropoffAddress}: ${trackUrl}`;
    try {
      await Share.share({ message, url: trackUrl, title: "Live RYVV Trip Safety Link" });
    } catch {
      // cancelled share
    }
  };

  const handleTriggerSos = async () => {
    if (!activeTrip) return;
    const fire = async () => {
      setBusy(true);
      try {
        const res = await api.triggerSos(activeTrip.id, {
          description: "Rider triggered in-app Emergency SOS panic button",
          lat: driverLocation?.lat ?? activeTrip.pickupLat,
          lng: driverLocation?.lng ?? activeTrip.pickupLng
        });
        setBanner({
          kind: "err",
          text: `EMERGENCY SOS ACTIVE (Incident #${res.incident.id.slice(0, 8)}). RYVV Safety Ops notified.`
        });
      } catch (err) {
        setBanner({ kind: "err", text: (err as Error).message });
      } finally {
        setBusy(false);
      }
    };

    if (Platform.OS === "web") {
      await fire();
      return;
    }

    Alert.alert(
      "Trigger Emergency SOS?",
      "This immediately alerts RYVV 24/7 Safety Operations with your live route and driver identity.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Send SOS Now", style: "destructive", onPress: () => void fire() }
      ]
    );
  };

  const applyStopSelection = (stop: SelectedStop) => {
    if (pickerTarget === "pickup") setPickup(stop);
    if (pickerTarget === "dropoff") setDropoff(stop);
    setPickerTarget(null);
    setSearchQuery("");
  };

  const routeKm = estimate ? estimate.route.distanceMeters / 1000 : undefined;
  const routeMin = estimate ? Math.max(3, Math.round(estimate.route.durationSeconds / 60)) : undefined;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* City Toggle + Live Status Header */}
        <View style={styles.headerRow}>
          <View
            style={[
              styles.cityTabs,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            {(["lagos", "abuja"] as const).map((slug) => {
              const active = citySlug === slug;
              return (
                <Pressable
                  key={slug}
                  onPress={() => handleSelectCity(slug)}
                  style={[
                    styles.cityTabBtn,
                    active && { backgroundColor: theme.brand.primary }
                  ]}
                >
                  <Text
                    style={[
                      styles.cityTabText,
                      { color: active ? theme.text.onBrand : theme.text.secondary }
                    ]}
                  >
                    {slug === "lagos" ? "Lagos" : "Abuja"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <RyvvBadge
            label={socketConnected ? "Live Dispatch" : "Reconnecting..."}
            tone={socketConnected ? "success" : "warning"}
          />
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

        {/* Interactive Corridor Map Preview */}
        <RyvvCityMapPreview
          cityLabel={estimate?.zone.name ?? (citySlug === "lagos" ? "Lagos Metropolitan" : "Abuja FCT")}
          pickupLabel={activeTrip ? activeTrip.pickupAddress : pickup.name}
          dropoffLabel={activeTrip ? activeTrip.dropoffAddress : dropoff.name}
          distanceKm={routeKm}
          etaMinutes={routeMin}
          statusTag={
            activeTrip
              ? activeTrip.status.replace(/_/g, " ")
              : selectedTier?.pricingMode === "BIDDING"
                ? "Fair Bidding"
                : "Fixed Fare"
          }
          driverCoords={driverLocation}
        />

        {/* ACTIVE TRIP LIVE HUD */}
        {activeTrip ? (
          <RyvvCard elevated brandBorder style={styles.activeCard}>
            <View style={styles.activeHeader}>
              <View>
                <Text style={[styles.sectionEyebrow, { color: theme.text.brandAccent }]}>
                  ACTIVE TRIP · {activeTrip.pricingMode}
                </Text>
                <Text style={[styles.activeTitle, { color: theme.text.primary }]}>
                  {activeTrip.status === "BIDDING_OPEN" && "Waiting for Driver Offers"}
                  {(activeTrip.status === "REQUESTED" ||
                    activeTrip.status === "DISPATCHING" ||
                    activeTrip.status === "REDISPATCHING") &&
                    "Finding Your Nearest Driver"}
                  {activeTrip.status === "ACCEPTED" && "Driver Is En Route to Pickup"}
                  {activeTrip.status === "DRIVER_ARRIVED" && "Your Driver Has Arrived"}
                  {activeTrip.status === "IN_PROGRESS" && "Heading to Your Destination"}
                </Text>
              </View>
              <Text style={[styles.fareHeadline, { color: theme.text.primary }]}>
                {formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)}
              </Text>
            </View>

            {/* 4-Digit Security Pickup PIN */}
            {activeTrip.pickupPin &&
            (activeTrip.status === "ACCEPTED" || activeTrip.status === "DRIVER_ARRIVED") ? (
              <View
                style={[
                  styles.pinBox,
                  { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                ]}
              >
                <View>
                  <Text style={[styles.pinEyebrow, { color: theme.text.secondary }]}>
                    4-DIGIT PICKUP SECURITY PIN
                  </Text>
                  <Text style={[styles.pinNote, { color: theme.text.muted }]}>
                    Give this code to your driver before starting the trip
                  </Text>
                </View>
                <Text style={[styles.pinValue, { color: theme.brand.primary }]}>
                  {activeTrip.pickupPin}
                </Text>
              </View>
            ) : null}

            {/* Live Incoming Driver Counter-Offers (inDrive Bidding) */}
            {activeTrip.status === "BIDDING_OPEN" ? (
              <View style={styles.offersBlock}>
                <Text style={[styles.subSectionTitle, { color: theme.text.secondary }]}>
                  Incoming Driver Offers ({incomingOffers.length})
                </Text>
                {incomingOffers.length === 0 ? (
                  <Text style={[styles.emptyOffers, { color: theme.text.muted }]}>
                    Nearby drivers are reviewing your {formatNgnFromKobo(activeTrip.proposedFareKobo)}{" "}
                    offer. Offers appear live here.
                  </Text>
                ) : (
                  incomingOffers.map((offer) => (
                    <View
                      key={offer.offerId}
                      style={[
                        styles.offerRow,
                        { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong }
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.offerDriver, { color: theme.text.primary }]}>
                          {offer.driverName} · ★ {offer.driverRating.toFixed(1)}
                        </Text>
                        <Text style={[styles.offerMeta, { color: theme.text.muted }]}>
                          {offer.vehicleSummary} · ~{Math.max(1, Math.round(offer.etaSeconds / 60))} min
                        </Text>
                      </View>
                      <View style={styles.offerRight}>
                        <Text style={[styles.offerPrice, { color: theme.text.primary }]}>
                          {formatNgnFromKobo(offer.offeredFareKobo)}
                        </Text>
                        <RyvvButton
                          label="Accept"
                          loading={busy}
                          onPress={() => void handleAcceptOffer(offer)}
                          style={styles.acceptMiniBtn}
                        />
                      </View>
                    </View>
                  ))
                )}
              </View>
            ) : null}

            {/* Safety & Actions Row */}
            <View style={styles.safetyActions}>
              <RyvvButton
                label="Share Live Trip"
                variant="secondary"
                onPress={() => void handleShareWhatsAppTrip()}
                leftIcon={<Share2 size={15} color={theme.text.primary} />}
                style={{ flex: 1 }}
              />
              <RyvvButton
                label="SOS"
                variant="danger"
                onPress={() => void handleTriggerSos()}
                leftIcon={<ShieldAlert size={15} color={theme.text.onBrand} />}
                style={{ minWidth: 96 }}
              />
            </View>

            {activeTrip.status !== "IN_PROGRESS" ? (
              <RyvvButton
                label="Cancel Ride"
                variant="ghost"
                disabled={busy}
                onPress={() => void handleCancelTrip()}
              />
            ) : null}
          </RyvvCard>
        ) : (
          /* BOOKING FLOW */
          <>
            {/* Route Dock */}
            <RyvvCard elevated style={styles.routeDock}>
              <View style={styles.stopRow}>
                <Pressable
                  onPress={() => setPickerTarget("pickup")}
                  style={[styles.stopField, { borderBottomColor: theme.border.subtle }]}
                >
                  <Text style={[styles.stopCaption, { color: theme.text.muted }]}>PICKUP POINT</Text>
                  <Text style={[styles.stopInputText, { color: theme.text.primary }]} numberOfLines={1}>
                    {pickup.name}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleUseCurrentGps()}
                  disabled={locating}
                  accessibilityLabel="Use current GPS location"
                  style={[
                    styles.iconSquare,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Crosshair size={18} color={theme.brand.primary} />
                </Pressable>
              </View>

              <View style={styles.stopRow}>
                <Pressable onPress={() => setPickerTarget("dropoff")} style={styles.stopField}>
                  <Text style={[styles.stopCaption, { color: theme.text.muted }]}>DESTINATION</Text>
                  <Text style={[styles.stopInputText, { color: theme.text.primary }]} numberOfLines={1}>
                    {dropoff.name}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const prevP = pickup;
                    setPickup(dropoff);
                    setDropoff(prevP);
                  }}
                  accessibilityLabel="Swap pickup and destination"
                  style={[
                    styles.iconSquare,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <ArrowUpDown size={17} color={theme.text.secondary} />
                </Pressable>
              </View>
            </RyvvCard>

            {/* Fleet Tier Cards with Transparent 3D WebP Icons */}
            <View style={styles.tiersSection}>
              <Text style={[styles.subSectionTitle, { color: theme.text.secondary }]}>
                Choose your ride
              </Text>
              {(estimate?.estimates ?? []).map((tier) => {
                const active = tier.categoryId === selectedTier?.categoryId;
                return (
                  <Pressable
                    key={tier.categoryId}
                    onPress={() => handleSelectTier(tier)}
                    style={[
                      styles.tierCard,
                      {
                        backgroundColor: active ? theme.bg.subtleTint : theme.bg.surfaceElevated,
                        borderColor: active ? theme.brand.primary : theme.border.subtle
                      }
                    ]}
                  >
                    <Image
                      source={getFleetIconForCode(tier.code)}
                      style={styles.tierCarImg}
                      resizeMode="contain"
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.tierTitleRow}>
                        <Text style={[styles.tierName, { color: theme.text.primary }]}>
                          {tier.name}
                        </Text>
                        <RyvvBadge
                          label={tier.pricingMode === "BIDDING" ? "FAIR BID" : "FIXED"}
                          tone={tier.pricingMode === "BIDDING" ? "brand" : "info"}
                        />
                      </View>
                      <Text style={[styles.tierMeta, { color: theme.text.muted }]}>
                        {tier.seatCapacity} seats · Min offer {formatNgnFromKobo(tier.minBidFareKobo)}
                      </Text>
                    </View>
                    <Text style={[styles.tierPrice, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(tier.recommendedFareKobo)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Dual-Mode Pricing Control: Interactive inDrive Fair Offer Stepper */}
            {selectedTier?.pricingMode === "BIDDING" ? (
              <RyvvCard elevated style={styles.bidBox}>
                <View>
                  <Text style={[styles.stopCaption, { color: theme.text.muted }]}>
                    YOUR FAIR OFFER (MIN {formatNgnFromKobo(selectedTier.minBidFareKobo)})
                  </Text>
                  <Text style={[styles.bidAmount, { color: theme.brand.primary }]}>
                    {formatNgnFromKobo(proposedFareKobo)}
                  </Text>
                </View>

                <View style={styles.bidControls}>
                  <Pressable
                    onPress={() =>
                      setProposedFareKobo((prev) =>
                        Math.max(selectedTier.minBidFareKobo, prev - BID_STEP_KOBO)
                      )
                    }
                    accessibilityLabel="Decrease fare offer by 200 Naira"
                    style={[
                      styles.stepBtn,
                      { borderColor: theme.border.strong, backgroundColor: theme.bg.canvas }
                    ]}
                  >
                    <Minus size={18} color={theme.text.primary} />
                  </Pressable>

                  <Pressable
                    onPress={() => setProposedFareKobo((prev) => prev + BID_STEP_KOBO)}
                    accessibilityLabel="Increase fare offer by 200 Naira"
                    style={[styles.stepBtn, { backgroundColor: theme.brand.primary, borderColor: theme.brand.primary }]}
                  >
                    <Plus size={18} color={theme.text.onBrand} />
                  </Pressable>
                </View>
              </RyvvCard>
            ) : null}

            {/* Payment Method Toggle (Cash vs Instant-Refund Wallet) */}
            <View style={styles.payRow}>
              {(
                [
                  { id: "CASH", label: "Cash", Icon: Banknote },
                  { id: "WALLET", label: "RYVV Wallet", Icon: WalletIcon }
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = paymentMethod === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setPaymentMethod(id)}
                    style={[
                      styles.payPill,
                      {
                        backgroundColor: active ? theme.bg.subtleTint : theme.bg.surface,
                        borderColor: active ? theme.brand.primary : theme.border.subtle
                      }
                    ]}
                  >
                    <Icon
                      size={16}
                      color={active ? theme.brand.primary : theme.text.secondary}
                    />
                    <Text
                      style={[
                        styles.payPillText,
                        { color: active ? theme.text.brandAccent : theme.text.secondary }
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Primary Request CTA */}
            <RyvvButton
              label={
                selectedTier
                  ? selectedTier.pricingMode === "BIDDING"
                    ? `Offer ${formatNgnFromKobo(proposedFareKobo)} · ${selectedTier.name}`
                    : `Book ${selectedTier.name} · ${formatNgnFromKobo(selectedTier.recommendedFareKobo)}`
                  : "Loading fares..."
              }
              loading={busy}
              disabled={!selectedTier}
              onPress={() => void handleRequestRide()}
            />
          </>
        )}
      </ScrollView>

      {/* Landmark & pg_trgm Cache Picker Modal */}
      <Modal
        visible={pickerTarget !== null}
        animationType="slide"
        onRequestClose={() => setPickerTarget(null)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border.subtle }]}>
            <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
              Select {pickerTarget === "pickup" ? "Pickup" : "Destination"}
            </Text>
            <Pressable
              onPress={() => setPickerTarget(null)}
              style={[styles.iconSquare, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <View style={styles.searchWrap}>
            <View
              style={[
                styles.searchBar,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.strong }
              ]}
            >
              <Search size={16} color={theme.text.muted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search Lagos or Abuja landmarks..."
                placeholderTextColor={theme.text.muted}
                autoFocus
                style={[styles.searchInput, { color: theme.text.primary }]}
              />
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalList}>
            {cachedResults.length > 0 ? (
              <>
                <Text style={[styles.listGroupTitle, { color: theme.text.brandAccent }]}>
                  LIVE SEARCH MATCHES
                </Text>
                {cachedResults.map((place) => (
                  <Pressable
                    key={place.id}
                    onPress={() =>
                      applyStopSelection({
                        name: place.name,
                        address: place.address,
                        lat: place.lat,
                        lng: place.lng
                      })
                    }
                    style={[styles.placeRow, { borderBottomColor: theme.border.subtle }]}
                  >
                    <MapPin size={17} color={theme.brand.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.placeName, { color: theme.text.primary }]}>
                        {place.name}
                      </Text>
                      <Text style={[styles.placeAddr, { color: theme.text.muted }]}>
                        {place.address}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </>
            ) : null}

            <Text style={[styles.listGroupTitle, { color: theme.text.muted }]}>
              POPULAR {citySlug.toUpperCase()} LANDMARKS
            </Text>
            {cityLandmarks.map((lm: PresetLandmark) => (
              <Pressable
                key={lm.id}
                onPress={() => applyStopSelection(lm)}
                style={[styles.placeRow, { borderBottomColor: theme.border.subtle }]}
              >
                <MapPin size={17} color={theme.text.secondary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.placeName, { color: theme.text.primary }]}>{lm.name}</Text>
                  <Text style={[styles.placeAddr, { color: theme.text.muted }]}>{lm.address}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 14,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  cityTabs: {
    flexDirection: "row",
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    padding: 3,
    gap: 4
  },
  cityTabBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: RYVV_RADII.pill
  },
  cityTabText: { fontSize: 13, fontWeight: "700" },
  banner: {
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  bannerText: { fontSize: 12, fontWeight: "600", lineHeight: 17 },
  routeDock: { padding: 14, gap: 10 },
  stopRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stopField: { flex: 1, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "transparent" },
  stopCaption: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  stopInputText: { fontSize: 15, fontWeight: "700", marginTop: 2 },
  iconSquare: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  tiersSection: { gap: 8 },
  subSectionTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 0.3 },
  tierCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  tierCarImg: { width: 54, height: 38 },
  tierTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  tierName: { fontSize: 15, fontWeight: "800" },
  tierMeta: { fontSize: 12, marginTop: 2 },
  tierPrice: { fontSize: 16, fontWeight: "800" },
  bidBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  bidAmount: { fontSize: 22, fontWeight: "800", marginTop: 2 },
  bidControls: { flexDirection: "row", gap: 8 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  payRow: { flexDirection: "row", gap: 10 },
  payPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  payPillText: { fontSize: 13, fontWeight: "700" },
  activeCard: { gap: 14 },
  activeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10
  },
  sectionEyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  activeTitle: { fontSize: 18, fontWeight: "800", marginTop: 2 },
  fareHeadline: { fontSize: 20, fontWeight: "800" },
  pinBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    padding: 12,
    gap: 10
  },
  pinEyebrow: { fontSize: 11, fontWeight: "800" },
  pinNote: { fontSize: 11, marginTop: 2 },
  pinValue: { fontSize: 24, fontWeight: "900", letterSpacing: 4 },
  offersBlock: { gap: 8 },
  emptyOffers: { fontSize: 13, lineHeight: 19 },
  offerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    padding: 12,
    gap: 10
  },
  offerDriver: { fontSize: 14, fontWeight: "700" },
  offerMeta: { fontSize: 12, marginTop: 2 },
  offerRight: { alignItems: "flex-end", gap: 6 },
  offerPrice: { fontSize: 16, fontWeight: "800" },
  acceptMiniBtn: { minHeight: 38, paddingHorizontal: 14, paddingVertical: 8 },
  safetyActions: { flexDirection: "row", gap: 10 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  searchWrap: { padding: 16, paddingBottom: 8 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  searchInput: { flex: 1, fontSize: 15, fontWeight: "600" },
  modalList: { paddingHorizontal: 16, paddingBottom: 28 },
  listGroupTitle: { fontSize: 11, fontWeight: "800", marginTop: 12, marginBottom: 6 },
  placeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1
  },
  placeName: { fontSize: 15, fontWeight: "700" },
  placeAddr: { fontSize: 12, marginTop: 2 }
});
