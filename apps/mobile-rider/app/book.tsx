import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Alert,
  AppState,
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
  View,
  type LayoutChangeEvent
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import {
  ArrowLeft,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  X
} from "lucide-react-native";
import {
  formatNgnFromKobo,
  haversineDistanceMeters,
  MIN_TRIP_DISTANCE_METERS,
  type TripCallSignalPayload,
  type TripOfferPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  bookingSheetReducer,
  createIdempotencyKey,
  createInitialBookingState,
  getCityLandmarks,
  RyvvApiError,
  RyvvButton,
  RyvvCancelReasonModal,
  RyvvCardWaveIcon,
  RyvvCashIcon,
  RyvvChatIcon,
  RyvvContactOptionsModal,
  RyvvDriverTrustSheet,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvInteractiveMap,
  RyvvLocationShareModal,
  RyvvMapSonarOverlay,
  RyvvPressableScale,
  RyvvPulseBeacon,
  RyvvRadarShareIcon,
  RyvvSafetyCenterModal,
  RyvvScanBar,
  RyvvSheetEntrance,
  RyvvSkeleton,
  RyvvSlidingPillTrack,
  RyvvSosBeaconIcon,
  RyvvTripChatModal,
  RyvvTripRatingModal,
  RyvvValuePop,
  RyvvVoiceCallModal,
  selectBookingDerived,
  useRyvvAuth,
  useRyvvTheme,
  type ActiveCallPhase,
  type AssignedDriverSummary,
  type BookingPaymentMethod,
  type CachedPlaceResult,
  type MapStopPoint,
  type PresetLandmark,
  type TripRecord
} from "@ryvv/mobile-core";
import { getFleetIconForCode } from "../src/assets";

const BID_STEP_KOBO = 20_000;

/** Lightweight in-session draft memory so navigating Back -> /book preserves user choices */
let sessionBookingDraft: {
  pickup?: MapStopPoint;
  dropoff?: MapStopPoint;
  paymentMethod?: BookingPaymentMethod;
} | null = null;

export default function RiderMapBookingScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket, socketConnected } = useRyvvAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    city?: string;
    destId?: string;
    pickupName?: string;
    pickupAddress?: string;
    pickupLat?: string;
    pickupLng?: string;
    dropoffName?: string;
    dropoffAddress?: string;
    dropoffLat?: string;
    dropoffLng?: string;
  }>();

  const citySlug = "lagos" as const;
  const cityLandmarks = useMemo(() => getCityLandmarks(citySlug), [citySlug]);

  const initialPickup = useMemo(() => {
    const lat = Number(params.pickupLat);
    const lng = Number(params.pickupLng);
    if (params.pickupAddress && Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) {
      return {
        name: params.pickupName || params.pickupAddress.split(",")[0] || params.pickupAddress,
        address: params.pickupAddress,
        lat,
        lng
      };
    }
    return sessionBookingDraft?.pickup ?? cityLandmarks[0]!;
  }, [cityLandmarks, params.pickupAddress, params.pickupLat, params.pickupLng, params.pickupName]);

  const initialDest = useMemo(() => {
    const lat = Number(params.dropoffLat);
    const lng = Number(params.dropoffLng);
    if (params.dropoffAddress && Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) {
      return {
        name: params.dropoffName || params.dropoffAddress.split(",")[0] || params.dropoffAddress,
        address: params.dropoffAddress,
        lat,
        lng
      };
    }
    if (params.destId) {
      const found = cityLandmarks.find((l) => l.id === params.destId);
      if (found) return found;
    }
    return sessionBookingDraft?.dropoff ?? cityLandmarks[1]!;
  }, [
    cityLandmarks,
    params.destId,
    params.dropoffAddress,
    params.dropoffLat,
    params.dropoffLng,
    params.dropoffName
  ]);

  const [pickup, setPickup] = useState<MapStopPoint>(() => initialPickup);
  const [dropoff, setDropoff] = useState<MapStopPoint>(() => initialDest);

  const [bookingState, dispatchBooking] = useReducer(
    bookingSheetReducer,
    sessionBookingDraft?.paymentMethod ?? "CASH",
    createInitialBookingState
  );
  const [estimateRetryTick, setEstimateRetryTick] = useState(0);

  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [noDriversNearby, setNoDriversNearby] = useState(false);
  const [assignedDriver, setAssignedDriver] = useState<AssignedDriverSummary | null>(null);
  const [activeRoutePoints, setActiveRoutePoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const [driverEtaSeconds, setDriverEtaSeconds] = useState<number | null>(null);
  const [incomingOffers, setIncomingOffers] = useState<TripOfferPayload[]>([]);
  const [driverLocation, setDriverLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [safetyCenterOpen, setSafetyCenterOpen] = useState(false);
  const [locationShareModalOpen, setLocationShareModalOpen] = useState(false);
  const [shareLiveLocation, setShareLiveLocation] = useState(true);
  const [riderLiveCoords, setRiderLiveCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [trustDriverTarget, setTrustDriverTarget] = useState<{
    driverId: string;
    name: string;
    avatarUrl?: string | null;
  } | null>(null);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [voiceCallState, setVoiceCallState] = useState<{
    callId: string;
    phase: ActiveCallPhase;
    isCaller: boolean;
    name: string;
    avatarUrl?: string | null;
  } | null>(null);
  const [ratingPrompt, setRatingPrompt] = useState<{
    tripId: string;
    driverName: string;
    driverAvatarUrl?: string | null;
    fareLabel: string;
  } | null>(null);

  const activeTripRef = useRef<TripRecord | null>(null);
  const assignedDriverRef = useRef<AssignedDriverSummary | null>(null);
  const submittingRef = useRef(false);
  const bookingIntentKeyRef = useRef<string>(createIdempotencyKey());
  useEffect(() => {
    activeTripRef.current = activeTrip;
  }, [activeTrip]);
  useEffect(() => {
    assignedDriverRef.current = assignedDriver;
  }, [assignedDriver]);

  // Persist lightweight in-session draft whenever user updates pickup/dropoff/payment
  useEffect(() => {
    sessionBookingDraft = {
      pickup,
      dropoff,
      paymentMethod: bookingState.paymentMethod
    };
  }, [pickup, dropoff, bookingState.paymentMethod]);

  const [pickerTarget, setPickerTarget] = useState<"pickup" | "dropoff" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [cachedResults, setCachedResults] = useState<CachedPlaceResult[]>([]);

  const [sheetHeight, setSheetHeight] = useState(350);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "info" | "err"; text: string } | null>(null);

  const controlsLocked = busy || Boolean(activeTrip);
  const derived = useMemo(
    () => selectBookingDerived(bookingState, { pickup, dropoff, locked: controlsLocked }),
    [bookingState, pickup, dropoff, controlsLocked]
  );

  // Rotate booking idempotency key whenever user intentionally modifies route, tier, offer, or payment
  useEffect(() => {
    bookingIntentKeyRef.current = createIdempotencyKey();
  }, [
    pickup.lat,
    pickup.lng,
    dropoff.lat,
    dropoff.lng,
    derived.selectedTier?.categoryId,
    derived.activeBaseFareKobo,
    bookingState.paymentMethod
  ]);

  const handleSheetLayout = (event: LayoutChangeEvent) => {
    const nextH = Math.round(event.nativeEvent.layout.height);
    if (nextH > 120 && Math.abs(nextH - sheetHeight) > 8) {
      setSheetHeight(nextH);
    }
  };

  const syncActiveTrip = useCallback(async () => {
    try {
      const res = await api.getActiveTrip();
      setActiveTrip(res.activeTrip);
      setDriverLocation(res.driverLocation);
      setAssignedDriver(res.assignedDriver ?? null);
      setActiveRoutePoints(res.routePoints ?? []);
      if (res.activeTrip) {
        socket.joinTripRoom(res.activeTrip.id);
        setIncomingOffers(
          res.offers.map((o) => ({
            offerId: o.id,
            tripId: o.tripId,
            driverId: o.driverId,
            driverName: o.driverName ?? "RYVV Driver",
            driverRating: o.driverRating ?? 0,
            driverCompletedTripsCount: o.driverCompletedTripsCount ?? 0,
            driverAvatarUrl: o.driverAvatarUrl ?? null,
            vehicleSummary: o.vehicleSummary ?? "Verified RYVV Sedan",
            offeredFareKobo: o.offeredFareKobo,
            etaSeconds: o.etaSeconds,
            status: "PENDING",
            expiresAtIso: o.expiresAt
          }))
        );
      } else {
        setIncomingOffers([]);
        setDriverEtaSeconds(null);
      }
    } catch {
      // ignore offline
    }
  }, [api, socket]);

  useEffect(() => {
    void syncActiveTrip();
  }, [syncActiveTrip, socketConnected]);

  // Reconcile live trip state immediately whenever app returns to foreground
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void syncActiveTrip();
      }
    });
    return () => sub.remove();
  }, [syncActiveTrip]);

  // Live Socket.IO offer + state + GPS updates
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;

    const onOfferReceived = (payload: TripOfferPayload) => {
      setNoDriversNearby(false);
      setNotice(null);
      setIncomingOffers((prev) => [payload, ...prev.filter((i) => i.offerId !== payload.offerId)]);
    };
    const onOfferExpired = ({ offerId }: { tripId: string; offerId: string }) => {
      setIncomingOffers((prev) => prev.filter((i) => i.offerId !== offerId));
    };
    const onTripState = (payload: TripStateUpdatePayload) => {
      if (payload.status === "ACCEPTED" || payload.status === "DRIVER_ARRIVED" || payload.status === "IN_PROGRESS") {
        void syncActiveTrip();
      }
      if (payload.status === "COMPLETED") {
        const latestDriver = assignedDriverRef.current;
        const latestTrip = activeTripRef.current;
        setRatingPrompt({
          tripId: payload.tripId,
          driverName: payload.driverName ?? latestDriver?.fullName ?? "your driver",
          driverAvatarUrl: latestDriver?.avatarUrl ?? null,
          fareLabel: formatNgnFromKobo(
            payload.agreedFareKobo ?? latestTrip?.agreedFareKobo ?? latestTrip?.proposedFareKobo ?? 0
          )
        });
      }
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
        setNotice(
          payload.status === "EXPIRED"
            ? {
                kind: "info",
                text: "No driver matched within 3 minutes. Adjust your offer or try another ride tier."
              }
            : null
        );
        setChatOpen(false);
        void syncActiveTrip();
      }
    };
    const onDriverLocation = (payload: { location: { lat: number; lng: number }; etaSeconds?: number }) => {
      setDriverLocation(payload.location);
      if (typeof payload.etaSeconds === "number") {
        setDriverEtaSeconds(payload.etaSeconds);
      }
    };
    const onCallSignal = (payload: TripCallSignalPayload) => {
      const currentTrip = activeTripRef.current;
      if (!currentTrip || payload.tripId !== currentTrip.id) return;
      if (payload.signal === "RINGING") {
        const validPayloadAvatar =
          payload.fromAvatarUrl && /^https?:\/\//i.test(payload.fromAvatarUrl)
            ? payload.fromAvatarUrl
            : null;
        setVoiceCallState({
          callId: payload.callId,
          phase: "INCOMING_RINGING",
          isCaller: false,
          name: payload.fromName ?? assignedDriverRef.current?.fullName ?? "RYVV Driver",
          avatarUrl: validPayloadAvatar ?? assignedDriverRef.current?.avatarUrl ?? null
        });
      } else if (payload.signal === "ACCEPTED") {
        setVoiceCallState((prev) =>
          prev && prev.callId === payload.callId ? { ...prev, phase: "CONNECTED" } : prev
        );
      } else if (payload.signal === "DECLINED" || payload.signal === "ENDED") {
        setVoiceCallState((prev) => (prev && prev.callId === payload.callId ? null : prev));
      }
    };

    raw.on("trip:offer:received", onOfferReceived);
    raw.on("trip:offer:expired", onOfferExpired);
    raw.on("trip:state:updated", onTripState);
    raw.on("trip:driver:location", onDriverLocation);
    raw.on("trip:call:signal", onCallSignal);

    return () => {
      raw.off("trip:offer:received", onOfferReceived);
      raw.off("trip:offer:expired", onOfferExpired);
      raw.off("trip:state:updated", onTripState);
      raw.off("trip:driver:location", onDriverLocation);
      raw.off("trip:call:signal", onCallSignal);
    };
  }, [socket, socketConnected, syncActiveTrip]);

  // Stream Rider live walking GPS to matched Driver while approaching pickup (if shareLiveLocation is ON)
  useEffect(() => {
    const canShare =
      Boolean(activeTrip) &&
      (activeTrip?.status === "ACCEPTED" || activeTrip?.status === "DRIVER_ARRIVED");
    if (!canShare || !activeTrip) {
      setRiderLiveCoords(null);
      return;
    }
    if (!shareLiveLocation) {
      setRiderLiveCoords(null);
      socket.emitRiderLocation({
        tripId: activeTrip.id,
        sharing: false,
        timestampMs: Date.now()
      });
      return;
    }

    let cancelled = false;
    const emitNow = async () => {
      if (Platform.OS === "web") return;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status !== "granted") return;
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        });
        if (cancelled) return;
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setRiderLiveCoords(coords);
        socket.emitRiderLocation({
          tripId: activeTrip.id,
          sharing: true,
          location: coords,
          timestampMs: Date.now()
        });
      } catch {
        // ignore transient GPS failure
      }
    };

    void emitNow();
    const timer = setInterval(() => void emitNow(), 8_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeTrip?.id, activeTrip?.status, shareLiveLocation, socket]);

  const handleStartFreeVoiceCall = () => {
    if (!activeTrip || !assignedDriver) return;
    const callId = createIdempotencyKey();
    setVoiceCallState({
      callId,
      phase: "OUTGOING_RINGING",
      isCaller: true,
      name: assignedDriver.fullName,
      avatarUrl: assignedDriver.avatarUrl ?? null
    });
    socket.emitCallSignal({
      tripId: activeTrip.id,
      callId,
      signal: "RINGING",
      timestampMs: Date.now()
    });
    void api.logTripCall(activeTrip.id, "CALL_OUTGOING", "Free private call").catch(() => undefined);
  };

  const handleAcceptVoiceCall = () => {
    if (!activeTrip || !voiceCallState) return;
    setVoiceCallState((prev) => (prev ? { ...prev, phase: "CONNECTED" } : null));
    socket.emitCallSignal({
      tripId: activeTrip.id,
      callId: voiceCallState.callId,
      signal: "ACCEPTED",
      timestampMs: Date.now()
    });
  };

  const handleEndVoiceCall = () => {
    if (activeTrip && voiceCallState) {
      socket.emitCallSignal({
        tripId: activeTrip.id,
        callId: voiceCallState.callId,
        signal: voiceCallState.phase === "INCOMING_RINGING" ? "DECLINED" : "ENDED",
        timestampMs: Date.now()
      });
    }
    setVoiceCallState(null);
  };

  const walkingDistanceMeters = useMemo(() => {
    if (
      !activeTrip ||
      !riderLiveCoords ||
      !shareLiveLocation ||
      (activeTrip.status !== "ACCEPTED" && activeTrip.status !== "DRIVER_ARRIVED")
    ) {
      return null;
    }
    return haversineDistanceMeters(riderLiveCoords, {
      lat: activeTrip.pickupLat,
      lng: activeTrip.pickupLng
    });
  }, [activeTrip, riderLiveCoords, shareLiveLocation]);

  // Live fare estimate with AbortController (cancels out-of-order requests cleanly) & min-distance guard
  useEffect(() => {
    const straightM = haversineDistanceMeters(
      { lat: pickup.lat, lng: pickup.lng },
      { lat: dropoff.lat, lng: dropoff.lng }
    );
    if (straightM < MIN_TRIP_DISTANCE_METERS) {
      dispatchBooking({
        type: "ESTIMATE_FAILED",
        error: "Pickup and destination are too close. Choose a destination at least 200m away."
      });
      return;
    }

    const controller = new AbortController();
    let active = true;
    dispatchBooking({ type: "ESTIMATE_STARTED" });

    void api
      .estimateFares(
        { lat: pickup.lat, lng: pickup.lng },
        { lat: dropoff.lat, lng: dropoff.lng },
        controller.signal
      )
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        dispatchBooking({ type: "ESTIMATE_SUCCEEDED", payload: res });
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        if (err instanceof RyvvApiError && err.code === "ABORTED") return;
        dispatchBooking({
          type: "ESTIMATE_FAILED",
          error: (err as Error).message || "Could not load fares. Please retry."
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [api, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng, estimateRetryTick]);

  // Cached landmark search via PostGIS pg_trgm
  useEffect(() => {
    if (!pickerTarget || searchQuery.trim().length < 2) {
      setCachedResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void api
        .searchPlaces(searchQuery.trim(), bookingState.estimate?.zone.id)
        .then((res) => setCachedResults(res.places))
        .catch(() => setCachedResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [api, pickerTarget, searchQuery, bookingState.estimate?.zone.id]);

  const handleRecenterGps = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      const resolved = await api.resolveZone(latitude, longitude).catch(() => null);
      if (!resolved?.supported) return;

      let humanName = "Current location";
      let humanAddress = "";

      if (Platform.OS !== "web") {
        const geo = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
        const first = geo[0];
        if (first) {
          const street = first.street || first.name || "";
          const area = first.district || first.subregion || first.city || "Lagos";
          const parts = [street, area].filter((p) => p && !/^\d+\.\d+/.test(p));
          if (parts.length > 0) {
            humanName = parts[0]!;
            humanAddress = parts.join(", ");
          }
        }
      } else {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=16`
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null) as {
          address?: { road?: string; suburb?: string; neighbourhood?: string; city?: string };
        } | null;
        if (nomRes?.address) {
          const road = nomRes.address.road ?? nomRes.address.neighbourhood ?? "";
          const suburb = nomRes.address.suburb ?? nomRes.address.city ?? "Lagos";
          const parts = [road, suburb].filter(Boolean);
          if (parts.length > 0) {
            humanName = parts[0]!;
            humanAddress = parts.join(", ");
          }
        }
      }

      if (!humanAddress) {
        // Fallback to nearest named Lagos landmark — never show ugly raw lat/lng coordinates
        let nearest = cityLandmarks[0]!;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const lm of cityLandmarks) {
          const d = haversineDistanceMeters({ lat: latitude, lng: longitude }, { lat: lm.lat, lng: lm.lng });
          if (d < bestDist) {
            bestDist = d;
            nearest = lm;
          }
        }
        humanName = `Near ${nearest.name}`;
        humanAddress = `Near ${nearest.name}, Lagos`;
      }

      setPickup({
        name: humanName,
        address: humanAddress,
        lat: latitude,
        lng: longitude
      });
    } catch {
      // ignore gps unavailable
    }
  };

  const handleRequestRide = async () => {
    if (submittingRef.current || !derived.canSubmit || !derived.selectedTier) return;
    submittingRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.createTrip({
        idempotencyKey: bookingIntentKeyRef.current,
        serviceType: "RIDE",
        vehicleCategoryId: derived.selectedTier.categoryId,
        pickup: { lat: pickup.lat, lng: pickup.lng, address: pickup.address },
        dropoff: { lat: dropoff.lat, lng: dropoff.lng, address: dropoff.address },
        paymentMethod: bookingState.paymentMethod,
        proposedFareKobo: derived.isBidding ? derived.activeBaseFareKobo : undefined
      });
      setActiveTrip(res.trip);
      socket.joinTripRoom(res.trip.id);
      if (res.dispatchedDriverIds.length === 0) {
        setNoDriversNearby(true);
        const tierLabel = derived.selectedTier.name.replace(/^RYVV\s+/i, "");
        const alternative =
          derived.selectedTier.code === "ECONOMY" ? "another ride tier" : "Go";
        setNotice({
          kind: "info",
          text: `No ${tierLabel} drivers are online nearby right now. We'll keep searching for up to 3 mins, or cancel to try ${alternative}.`
        });
      } else {
        setNoDriversNearby(false);
      }
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
      if (err instanceof RyvvApiError && err.code === "ACTIVE_TRIP_EXISTS") {
        void syncActiveTrip();
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleAcceptOffer = async (offer: TripOfferPayload) => {
    if (!activeTrip || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.acceptTripOffer(activeTrip.id, offer.offerId);
      setActiveTrip(res.trip);
      setIncomingOffers([]);
      void syncActiveTrip();
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleDeclineOffer = async (offer: TripOfferPayload) => {
    if (!activeTrip || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await api.rejectTripOffer(activeTrip.id, offer.offerId);
      setIncomingOffers((prev) => prev.filter((o) => o.offerId !== offer.offerId));
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleCancelTrip = async (reason = "Cancelled by rider") => {
    if (!activeTrip || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await api.cancelTrip(activeTrip.id, reason);
      socket.leaveTripRoom(activeTrip.id);
      setActiveTrip(null);
      setNoDriversNearby(false);
      setAssignedDriver(null);
      setIncomingOffers([]);
      setCancelModalOpen(false);
      bookingIntentKeyRef.current = createIdempotencyKey();
      dispatchBooking({ type: "RESET_TO_SELECTED_TIER_SUGGESTED" });
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      submittingRef.current = false;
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
          text: `Emergency SOS logged (Ref #${res.incident.id.slice(0, 8)}). Safety Ops alerted.`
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

  const {
    selectedTier,
    isBidding,
    digitalBookingFeeKobo,
    activeBaseFareKobo,
    atBidFloor,
    atBidCeiling,
    sameStopError,
    canSubmit,
    ctaLabel
  } = derived;
  const estimate = bookingState.estimate;
  const estimating = bookingState.estimating;
  const paymentMethod = bookingState.paymentMethod;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }]}>
      {/* True 100% Edge-to-Edge Full-Screen Map (eliminates blank space under map completely!) */}
      <View style={StyleSheet.absoluteFill}>
        <RyvvInteractiveMap
          bottomOverlayInset={sheetHeight}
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
          riderLiveCoords={shareLiveLocation ? riderLiveCoords : null}
          walkingDistanceMeters={walkingDistanceMeters}
          routeCoordinates={
            activeTrip && activeRoutePoints.length >= 2
              ? activeRoutePoints
              : estimate?.route.points
          }
          showPickupCallout={!activeTrip}
          onPressPickupCallout={() => setPickerTarget("pickup")}
          onPressRecenter={() => void handleRecenterGps()}
          rightFloatingSlot={
            activeTrip ? (
              <>
                {(activeTrip.status === "ACCEPTED" || activeTrip.status === "DRIVER_ARRIVED") ? (
                  <RyvvPressableScale
                    scaleTo={0.92}
                    onPress={() => setLocationShareModalOpen(true)}
                    accessibilityLabel={
                      shareLiveLocation
                        ? "Live location sharing active. Tap to manage"
                        : "Live location sharing paused. Tap to enable"
                    }
                    style={[
                      styles.mapBeaconBtn,
                      {
                        backgroundColor: shareLiveLocation
                          ? isDark
                            ? "rgba(24, 160, 251, 0.24)"
                            : "rgba(235, 244, 255, 0.96)"
                          : isDark
                            ? "rgba(16, 27, 51, 0.94)"
                            : "#FFFFFF",
                        borderColor: shareLiveLocation ? theme.brand.velocitySky : theme.border.subtle
                      }
                    ]}
                  >
                    <Radio
                      size={19}
                      color={shareLiveLocation ? theme.brand.velocitySky : theme.text.muted}
                    />
                  </RyvvPressableScale>
                ) : null}
                <RyvvPressableScale
                  scaleTo={0.94}
                  onPress={() => setSafetyCenterOpen(true)}
                  accessibilityLabel="Open RYVV Safety Center"
                  style={[
                    styles.mapSafetyPill,
                    {
                      backgroundColor: isDark ? "rgba(10, 18, 36, 0.95)" : "#FFFFFF",
                      borderColor: theme.border.brand
                    }
                  ]}
                >
                  <ShieldCheck size={17} color={theme.brand.velocitySky} />
                  <Text style={[styles.mapSafetyPillText, { color: theme.text.primary }]}>
                    Safety
                  </Text>
                </RyvvPressableScale>
              </>
            ) : null
          }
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

      {/* Live Concentric Radar Sonar Over Map While Searching for Drivers */}
      {activeTrip &&
      (activeTrip.status === "BIDDING_OPEN" ||
        activeTrip.status === "REQUESTED" ||
        activeTrip.status === "DISPATCHING" ||
        activeTrip.status === "REDISPATCHING") ? (
        <RyvvMapSonarOverlay bottomInset={sheetHeight} color={theme.brand.velocitySky} />
      ) : null}

      {/* Floating Sculpted Bottom Sheet Gliding Up Smoothly Over Full-Screen Map */}
      <RyvvSheetEntrance
        delay={110}
        onLayout={handleSheetLayout}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.bg.surfaceElevated,
            borderColor: theme.border.subtle
          }
        ]}
      >
        <View style={styles.handleRow}>
          <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
        </View>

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
              <Pressable onPress={() => setNotice(null)} hitSlop={10} accessibilityLabel="Dismiss">
                <X size={15} color={theme.text.muted} />
              </Pressable>
            </View>
          ) : null}

          {activeTrip ? (
            <RyvvFadeSlide key={`active-${activeTrip.status}`} distance={12} duration={300} style={styles.activeBody}>
              {/* Live Radar Status Strip */}
              <View style={styles.activeTop}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.livePillRow}>
                    <RyvvPulseBeacon
                      color={theme.brand.velocitySky}
                      size={8}
                      ringScale={2.6}
                    />
                    <Text style={[styles.liveEyebrow, { color: theme.text.brandAccent }]}>
                      {activeTrip.status === "BIDDING_OPEN"
                        ? "LIVE OFFER BROADCAST"
                        : activeTrip.status === "ACCEPTED"
                          ? "DRIVER EN ROUTE"
                          : activeTrip.status === "DRIVER_ARRIVED"
                            ? "DRIVER AT PICKUP"
                            : activeTrip.status === "IN_PROGRESS"
                              ? "TRIP IN PROGRESS"
                              : "MATCHING DRIVER"}
                    </Text>
                  </View>
                  <Text style={[styles.activeHeading, { color: theme.text.primary }]}>
                    {activeTrip.status === "BIDDING_OPEN" && "Waiting for driver offers"}
                    {(activeTrip.status === "REQUESTED" ||
                      activeTrip.status === "DISPATCHING" ||
                      activeTrip.status === "REDISPATCHING") &&
                      "Finding a driver nearby"}
                    {activeTrip.status === "ACCEPTED" && "Driver is on the way"}
                    {activeTrip.status === "DRIVER_ARRIVED" && "Your driver has arrived"}
                    {activeTrip.status === "IN_PROGRESS" && "Heading to destination"}
                  </Text>
                  <Text style={[styles.activeRoute, { color: theme.text.muted }]} numberOfLines={1}>
                    To {activeTrip.dropoffAddress}
                  </Text>
                </View>

                <View
                  style={[
                    styles.fareBadge,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.fareBadgeLabel, { color: theme.text.muted }]}>
                    {activeTrip.paymentMethod === "CARD" ? "PAYSTACK" : "CASH"}
                  </Text>
                  <Text style={[styles.activeFare, { color: theme.text.primary }]}>
                    {formatNgnFromKobo(
                      (activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo) +
                        (activeTrip.paymentMethod === "CARD"
                          ? (activeTrip.riderBookingFeeKobo ?? digitalBookingFeeKobo)
                          : 0)
                    )}
                  </Text>
                  {activeTrip.paymentMethod === "CARD" ? (
                    <Text style={[styles.fareBadgeSub, { color: theme.text.muted }]}>
                      incl. {formatNgnFromKobo(activeTrip.riderBookingFeeKobo ?? digitalBookingFeeKobo)} fee
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* Enriched In-Trip Driver Details Card + Live ETA + Private Chat & Call */}
              {assignedDriver &&
              (activeTrip.status === "ACCEPTED" ||
                activeTrip.status === "DRIVER_ARRIVED" ||
                activeTrip.status === "IN_PROGRESS") ? (
                <View
                  style={[
                    styles.driverCard,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      setTrustDriverTarget({
                        driverId: assignedDriver.driverId,
                        name: assignedDriver.fullName,
                        avatarUrl: assignedDriver.avatarUrl ?? null
                      })
                    }
                    style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1, minWidth: 0 }}
                    accessibilityLabel={`Inspect ${assignedDriver.fullName} profile and verifications`}
                  >
                  {assignedDriver.avatarUrl ? (
                    <Image
                      source={{ uri: assignedDriver.avatarUrl }}
                      style={[styles.driverAvatarImg, { borderColor: theme.brand.velocitySky }]}
                    />
                  ) : (
                    <View style={[styles.driverAvatar, { backgroundColor: theme.brand.primary }]}>
                      <Text style={styles.driverAvatarText}>
                        {assignedDriver.fullName.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.driverNameRow}>
                      <Text
                        style={[styles.driverName, { color: theme.text.primary }]}
                        numberOfLines={1}
                      >
                        {assignedDriver.fullName}
                      </Text>
                      {assignedDriver.completedTripsCount > 0 ? (
                        <Text style={[styles.driverRating, { color: theme.text.brandAccent }]}>
                          ★ {assignedDriver.ratingAvg.toFixed(1)}
                        </Text>
                      ) : (
                        <View
                          style={[
                            styles.newDriverPill,
                            { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                          ]}
                        >
                          <Text style={[styles.newDriverText, { color: theme.text.brandAccent }]}>
                            New
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.driverVeh, { color: theme.text.muted }]} numberOfLines={1}>
                      {assignedDriver.vehicle
                        ? `${assignedDriver.vehicle.color} ${assignedDriver.vehicle.make} ${assignedDriver.vehicle.model}`
                        : "Verified RYVV Partner"}
                    </Text>
                    <View style={styles.driverChipsRow}>
                      {assignedDriver.vehicle?.plateNumber ? (
                        <View
                          style={[
                            styles.plateBadge,
                            { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong }
                          ]}
                        >
                          <Text style={[styles.plateText, { color: theme.text.primary }]}>
                            {assignedDriver.vehicle.plateNumber}
                          </Text>
                        </View>
                      ) : null}
                      {driverEtaSeconds ? (
                        <Text style={[styles.etaText, { color: theme.text.brandAccent }]}>
                          {activeTrip.status === "IN_PROGRESS"
                            ? `Arriving in ~${Math.max(1, Math.round(driverEtaSeconds / 60))} min`
                            : `~${Math.max(1, Math.round(driverEtaSeconds / 60))} min away`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  </Pressable>

                  <View style={styles.commBtns}>
                    <RyvvPressableScale
                      scaleTo={0.9}
                      onPress={() => setChatOpen(true)}
                      accessibilityLabel="Message driver"
                      style={[
                        styles.commBtn,
                        { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                      ]}
                    >
                      <RyvvChatIcon size={19} color={theme.text.brandAccent} filled />
                    </RyvvPressableScale>
                    <RyvvPressableScale
                      scaleTo={0.9}
                      onPress={() => setContactModalOpen(true)}
                      accessibilityLabel="Call driver"
                      style={[
                        styles.commBtn,
                        { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                      ]}
                    >
                      <Phone size={17} color={theme.text.primary} />
                    </RyvvPressableScale>
                  </View>
                </View>
              ) : null}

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
                      Share with your driver before boarding
                    </Text>
                  </View>
                  <Text style={[styles.pinDigits, { color: theme.text.brandAccent }]}>
                    {activeTrip.pickupPin}
                  </Text>
                </View>
              ) : null}

              {activeTrip.status === "BIDDING_OPEN" ||
              activeTrip.status === "REQUESTED" ||
              activeTrip.status === "DISPATCHING" ||
              activeTrip.status === "REDISPATCHING" ? (
                <RyvvScanBar
                  color={theme.brand.velocitySky}
                  trackColor={theme.bg.subtleTint}
                  height={3}
                />
              ) : null}

              {activeTrip.status === "BIDDING_OPEN" ? (
                <View style={styles.offersList}>
                  {incomingOffers.length === 0 ? (
                    <Text style={[styles.waitingText, { color: theme.text.secondary }]}>
                      {noDriversNearby ? (
                        <>
                          Scanning Lagos for the next available driver at your{" "}
                          <Text style={{ fontWeight: "800", color: theme.text.primary }}>
                            {formatNgnFromKobo(activeTrip.proposedFareKobo)}
                          </Text>{" "}
                          offer.
                        </>
                      ) : (
                        <>
                          Nearby Lagos drivers are viewing your{" "}
                          <Text style={{ fontWeight: "800", color: theme.text.primary }}>
                            {formatNgnFromKobo(activeTrip.proposedFareKobo)}
                          </Text>{" "}
                          offer right now.
                        </>
                      )}
                    </Text>
                  ) : (
                    incomingOffers.map((offer) => {
                      const isNewDriver = (offer.driverCompletedTripsCount ?? 0) === 0;
                      const etaMins = Math.max(1, Math.round(offer.etaSeconds / 60));
                      return (
                        <View
                          key={offer.offerId}
                          style={[
                            styles.offerCard,
                            { backgroundColor: theme.bg.surface, borderColor: theme.border.brand }
                          ]}
                        >
                          <Pressable
                            onPress={() =>
                              setTrustDriverTarget({
                                driverId: offer.driverId,
                                name: offer.driverName,
                                avatarUrl: offer.driverAvatarUrl ?? null
                              })
                            }
                            style={styles.offerTopRow}
                          >
                            {offer.driverAvatarUrl ? (
                              <Image
                                source={{ uri: offer.driverAvatarUrl }}
                                style={[
                                  styles.offerAvatarImg,
                                  { borderColor: theme.brand.velocitySky }
                                ]}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.offerAvatar,
                                  { backgroundColor: theme.brand.primary }
                                ]}
                              >
                                <Text style={styles.offerAvatarText}>
                                  {offer.driverName.slice(0, 1).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View style={styles.driverNameRow}>
                                <Text
                                  style={[styles.offerName, { color: theme.text.primary }]}
                                  numberOfLines={1}
                                >
                                  {offer.driverName}
                                </Text>
                                {isNewDriver ? (
                                  <View
                                    style={[
                                      styles.newDriverPill,
                                      {
                                        backgroundColor: theme.bg.subtleTint,
                                        borderColor: theme.border.brand
                                      }
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.newDriverText,
                                        { color: theme.text.brandAccent }
                                      ]}
                                    >
                                      New
                                    </Text>
                                  </View>
                                ) : (
                                  <Text
                                    style={[
                                      styles.driverRating,
                                      { color: theme.text.brandAccent }
                                    ]}
                                  >
                                    ★ {offer.driverRating.toFixed(1)}
                                  </Text>
                                )}
                              </View>
                              <Text
                                style={[styles.offerMeta, { color: theme.text.muted }]}
                                numberOfLines={1}
                              >
                                {offer.vehicleSummary}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.etaBadge,
                                {
                                  backgroundColor: theme.bg.canvas,
                                  borderColor: theme.border.subtle
                                }
                              ]}
                            >
                              <Text style={[styles.etaBadgeText, { color: theme.text.secondary }]}>
                                {etaMins} min
                              </Text>
                            </View>
                          </Pressable>

                          <View
                            style={[
                              styles.offerFooterRow,
                              { borderTopColor: theme.border.subtle }
                            ]}
                          >
                            <View>
                              <Text style={[styles.offerFareLabel, { color: theme.text.muted }]}>
                                DRIVER OFFER
                              </Text>
                              <Text style={[styles.offerFare, { color: theme.text.primary }]}>
                                {formatNgnFromKobo(offer.offeredFareKobo)}
                              </Text>
                            </View>
                            <View style={styles.offerBtnGroup}>
                              <RyvvPressableScale
                                scaleTo={0.94}
                                disabled={busy}
                                onPress={() => void handleDeclineOffer(offer)}
                                accessibilityRole="button"
                                accessibilityLabel={`Decline offer from ${offer.driverName}`}
                                style={[
                                  styles.declineOfferBtn,
                                  {
                                    backgroundColor: theme.bg.canvas,
                                    borderColor: theme.border.strong,
                                    opacity: busy ? 0.5 : 1
                                  }
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.declineOfferText,
                                    { color: theme.text.secondary }
                                  ]}
                                >
                                  Decline
                                </Text>
                              </RyvvPressableScale>
                              <RyvvButton
                                label="Accept"
                                loading={busy}
                                onPress={() => void handleAcceptOffer(offer)}
                                style={styles.miniAccept}
                              />
                            </View>
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              ) : null}

              {/* Profound, Deliberate RYVV Safety Console (Share Live Route + Emergency SOS) */}
              <View style={styles.safetyDock}>
                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  onPress={() => void handleShareTrip()}
                  style={[
                    styles.shareTile,
                    {
                      backgroundColor: theme.bg.surface,
                      borderColor: theme.border.subtle
                    }
                  ]}
                >
                  <RyvvIconBadge tone="success" size={40}>
                    <RyvvRadarShareIcon size={20} color={theme.semantic.successText} />
                  </RyvvIconBadge>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.safetyTileTitle, { color: theme.text.primary }]}>
                      Share live route
                    </Text>
                    <Text style={[styles.safetyTileSub, { color: theme.text.muted }]} numberOfLines={1}>
                      WhatsApp tracking link
                    </Text>
                  </View>
                </RyvvPressableScale>

                <RyvvPressableScale
                  haptic="light"
                  onPress={() => setSafetyCenterOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Open Safety Center and Emergency 112"
                  style={[
                    styles.sosTile,
                    {
                      backgroundColor: isDark ? "#2A1219" : "#FEF2F2",
                      borderColor: isDark ? "rgba(248, 113, 113, 0.45)" : "#FCA5A5"
                    }
                  ]}
                >
                  <View style={styles.sosBeaconWrap}>
                    <RyvvSosBeaconIcon size={20} color="#FFFFFF" />
                  </View>
                  <View style={{ minWidth: 0 }}>
                    <Text style={[styles.sosTitle, { color: theme.semantic.dangerText }]}>
                      Safety
                    </Text>
                    <Text style={[styles.sosSub, { color: theme.text.muted }]}>112 &amp; Ops</Text>
                  </View>
                </RyvvPressableScale>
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
                  leftIcon={<RyvvCardWaveIcon size={17} color="#FFFFFF" />}
                />
              ) : null}

              {activeTrip.status !== "IN_PROGRESS" ? (
                <Pressable
                  disabled={busy}
                  onPress={() => setCancelModalOpen(true)}
                  style={styles.cancelRow}
                >
                  <Text style={[styles.cancelText, { color: theme.text.muted }]}>
                    Cancel ride request
                  </Text>
                </Pressable>
              ) : null}
            </RyvvFadeSlide>
          ) : (
            <RyvvFadeSlide key="configure-ride" distance={10} duration={280} style={{ gap: 12 }}>
              {/* Inline Estimate Failure / Same-Stop Guard with Retry */}
              {sameStopError || bookingState.estimateError ? (
                <View
                  style={[
                    styles.estimateAlertBox,
                    {
                      backgroundColor: theme.semantic.dangerBg,
                      borderColor: theme.semantic.dangerBorder
                    }
                  ]}
                >
                  <Text style={[styles.noticeText, { color: theme.semantic.dangerText }]}>
                    {sameStopError ?? bookingState.estimateError}
                  </Text>
                  {!sameStopError ? (
                    <RyvvPressableScale
                      scaleTo={0.94}
                      onPress={() => setEstimateRetryTick((t) => t + 1)}
                      style={[
                        styles.retryChip,
                        { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong }
                      ]}
                    >
                      <RefreshCw size={13} color={theme.text.primary} />
                      <Text style={[styles.retryChipText, { color: theme.text.primary }]}>
                        Retry
                      </Text>
                    </RyvvPressableScale>
                  ) : null}
                </View>
              ) : null}

              {/* 3-Column Equal-Width Vehicle Grid — Shimmer Skeleton While Estimating, Tactile Spring Cards When Ready */}
              <View style={styles.tierGrid}>
                {estimating || !estimate
                  ? [0, 1, 2].map((idx) => (
                      <View
                        key={`skel-${idx}`}
                        style={[
                          styles.tierCard,
                          {
                            backgroundColor: theme.bg.surface,
                            borderColor: theme.border.subtle,
                            gap: 8
                          }
                        ]}
                      >
                        <RyvvSkeleton width={58} height={34} borderRadius={10} />
                        <RyvvSkeleton width={48} height={11} borderRadius={6} />
                        <RyvvSkeleton width={62} height={13} borderRadius={6} />
                      </View>
                    ))
                  : estimate.estimates.slice(0, 3).map((tier, idx) => {
                      const active = tier.categoryId === selectedTier?.categoryId;
                      return (
                        <RyvvFadeSlide
                          key={tier.categoryId}
                          delay={idx * 65}
                          distance={12}
                          duration={340}
                          style={{ flex: 1 }}
                        >
                          <RyvvPressableScale
                            scaleTo={0.94}
                            disabled={controlsLocked || bookingState.estimateStale}
                            onPress={() =>
                              dispatchBooking({
                                type: "SELECT_TIER",
                                categoryId: tier.categoryId,
                                locked: controlsLocked
                              })
                            }
                            style={[
                              styles.tierCard,
                              {
                                backgroundColor: active ? theme.bg.subtleTint : theme.bg.surface,
                                borderColor: active ? theme.brand.velocitySky : theme.border.subtle,
                                borderWidth: active ? 2 : 1.25,
                                opacity: controlsLocked || bookingState.estimateStale ? 0.55 : 1,
                                transform: [{ translateY: active ? -2 : 0 }]
                              }
                            ]}
                          >
                            <RyvvValuePop triggerKey={active ? "on" : "off"}>
                              <Image
                                source={getFleetIconForCode(tier.code)}
                                style={styles.tierThumb}
                                resizeMode="contain"
                              />
                            </RyvvValuePop>
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.82}
                              style={[
                                styles.tierLabel,
                                { color: active ? theme.text.brandAccent : theme.text.primary }
                              ]}
                            >
                              {tier.name.replace(/^RYVV\s+/i, "")}
                            </Text>
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.8}
                              style={[styles.tierFare, { color: theme.text.primary }]}
                            >
                              {formatNgnFromKobo(tier.recommendedFareKobo)}
                            </Text>
                          </RyvvPressableScale>
                        </RyvvFadeSlide>
                      );
                    })}
              </View>

              {/* Sculpted Destination Bar */}
              <RyvvPressableScale
                scaleTo={0.985}
                disabled={controlsLocked}
                onPress={() => setPickerTarget("dropoff")}
                style={[
                  styles.whereInput,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: theme.border.subtle,
                    opacity: controlsLocked ? 0.6 : 1
                  }
                ]}
              >
                <RyvvIconBadge tone="brand" size={34}>
                  <Search size={16} color={theme.text.brandAccent} />
                </RyvvIconBadge>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.whereLabel, { color: theme.text.muted }]} numberOfLines={1}>
                    {isBidding ? "DESTINATION · SET YOUR FARE" : "DESTINATION"}
                  </Text>
                  <Text style={[styles.whereValue, { color: theme.text.primary }]} numberOfLines={1}>
                    {dropoff.name}
                  </Text>
                </View>
                {estimating || !estimate ? (
                  <RyvvSkeleton width={56} height={24} borderRadius={8} />
                ) : (
                  <View
                    style={[
                      styles.distBadge,
                      { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                    ]}
                  >
                    <Text style={[styles.distPill, { color: theme.text.secondary }]}>
                      {(estimate.route.distanceMeters / 1000).toFixed(1)} km
                    </Text>
                  </View>
                )}
              </RyvvPressableScale>

              {/* Pristine Symmetric Fair-Offer Dial with Min Floor & 2.5x/₦250k Max Ceiling */}
              {isBidding && selectedTier && !sameStopError ? (
                <View
                  style={[
                    styles.offerDial,
                    {
                      backgroundColor: theme.bg.surface,
                      borderColor: theme.border.subtle,
                      opacity: controlsLocked || estimating || bookingState.estimateStale ? 0.55 : 1
                    }
                  ]}
                >
                  <RyvvPressableScale
                    disabled={atBidFloor || controlsLocked || estimating || bookingState.estimateStale}
                    scaleTo={0.92}
                    onPress={() =>
                      dispatchBooking({
                        type: "ADJUST_OFFER",
                        deltaKobo: -BID_STEP_KOBO,
                        locked: controlsLocked
                      })
                    }
                    accessibilityLabel="Decrease offer by 200 Naira"
                    style={[
                      styles.dialStepBtn,
                      {
                        backgroundColor: theme.bg.canvas,
                        borderColor: theme.border.strong,
                        opacity:
                          atBidFloor || controlsLocked || estimating || bookingState.estimateStale
                            ? 0.38
                            : 1
                      }
                    ]}
                  >
                    <Minus size={14} color={theme.text.primary} />
                    <Text style={[styles.dialStepLabel, { color: theme.text.primary }]}>₦200</Text>
                  </RyvvPressableScale>

                  <View style={styles.offerCenter}>
                    <Text style={[styles.offerCaption, { color: theme.text.muted }]} numberOfLines={1}>
                      YOUR FAIR OFFER
                    </Text>
                    <RyvvValuePop triggerKey={activeBaseFareKobo}>
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[styles.offerNum, { color: theme.text.primary }]}
                      >
                        {formatNgnFromKobo(activeBaseFareKobo)}
                      </Text>
                    </RyvvValuePop>
                  </View>

                  <RyvvPressableScale
                    disabled={atBidCeiling || controlsLocked || estimating || bookingState.estimateStale}
                    scaleTo={0.92}
                    onPress={() =>
                      dispatchBooking({
                        type: "ADJUST_OFFER",
                        deltaKobo: BID_STEP_KOBO,
                        locked: controlsLocked
                      })
                    }
                    accessibilityLabel="Increase offer by 200 Naira"
                    style={[
                      styles.dialStepBtn,
                      {
                        backgroundColor: theme.bg.subtleTint,
                        borderColor: theme.border.brand,
                        opacity:
                          atBidCeiling || controlsLocked || estimating || bookingState.estimateStale
                            ? 0.38
                            : 1
                      }
                    ]}
                  >
                    <Plus size={14} color={theme.text.brandAccent} />
                    <Text style={[styles.dialStepLabel, { color: theme.text.brandAccent }]}>
                      ₦200
                    </Text>
                  </RyvvPressableScale>
                </View>
              ) : null}

              {/* Spring-Gliding 2-Way Segmented Payment Switcher */}
              <RyvvSlidingPillTrack
                count={2}
                activeIndex={paymentMethod === "CASH" ? 0 : 1}
                pillBackground={theme.bg.subtleTint}
                pillBorderColor={theme.border.brand}
                padding={4}
                borderRadius={13}
                style={[
                  styles.paymentSwitchTrack,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: theme.border.subtle,
                    opacity: controlsLocked ? 0.6 : 1
                  }
                ]}
              >
                <Pressable
                  disabled={controlsLocked}
                  onPress={() =>
                    dispatchBooking({
                      type: "SET_PAYMENT_METHOD",
                      paymentMethod: "CASH",
                      locked: controlsLocked
                    })
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ checked: paymentMethod === "CASH" }}
                  style={styles.paymentSegment}
                >
                  <RyvvCashIcon
                    size={17}
                    color={paymentMethod === "CASH" ? theme.text.brandAccent : theme.text.muted}
                  />
                  <View style={{ flexShrink: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.paySegTitle,
                        {
                          color:
                            paymentMethod === "CASH" ? theme.text.primary : theme.text.secondary
                        }
                      ]}
                    >
                      Cash / Transfer
                    </Text>
                    <Text numberOfLines={1} style={[styles.paySegSub, { color: theme.text.muted }]}>
                      Pay driver · ₦0 fee
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  disabled={controlsLocked}
                  onPress={() =>
                    dispatchBooking({
                      type: "SET_PAYMENT_METHOD",
                      paymentMethod: "CARD",
                      locked: controlsLocked
                    })
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ checked: paymentMethod === "CARD" }}
                  style={styles.paymentSegment}
                >
                  <RyvvCardWaveIcon
                    size={17}
                    color={paymentMethod === "CARD" ? theme.text.brandAccent : theme.text.muted}
                  />
                  <View style={{ flexShrink: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.paySegTitle,
                        {
                          color:
                            paymentMethod === "CARD" ? theme.text.primary : theme.text.secondary
                        }
                      ]}
                    >
                      Pay in app
                    </Text>
                    <Text numberOfLines={1} style={[styles.paySegSub, { color: theme.text.muted }]}>
                      Card · +{formatNgnFromKobo(digitalBookingFeeKobo)}
                    </Text>
                  </View>
                </Pressable>
              </RyvvSlidingPillTrack>

              {/* Primary Gradient CTA */}
              <RyvvButton
                label={ctaLabel}
                loading={busy}
                disabled={!canSubmit}
                onPress={() => void handleRequestRide()}
              />
            </RyvvFadeSlide>
          )}
        </ScrollView>
      </RyvvSheetEntrance>

      {/* Private In-Trip Chat Modal */}
      <RyvvTripChatModal
        visible={chatOpen}
        tripId={activeTrip?.id ?? null}
        counterpartyName={assignedDriver?.fullName ?? "RYVV Driver"}
        counterpartyAvatarUrl={assignedDriver?.avatarUrl ?? null}
        role="RIDER"
        onPressCall={
          assignedDriver
            ? () => {
                setChatOpen(false);
                setContactModalOpen(true);
              }
            : undefined
        }
        onClose={() => setChatOpen(false)}
      />

      {/* Driver Trust Profile & Verifications Sheet */}
      <RyvvDriverTrustSheet
        visible={Boolean(trustDriverTarget)}
        driverId={trustDriverTarget?.driverId ?? null}
        fallbackName={trustDriverTarget?.name}
        fallbackAvatarUrl={trustDriverTarget?.avatarUrl}
        onClose={() => setTrustDriverTarget(null)}
      />

      {/* Dedicated In-Trip RYVV Safety Center */}
      <RyvvSafetyCenterModal
        visible={safetyCenterOpen}
        tripId={activeTrip?.id ?? null}
        assignedDriver={assignedDriver}
        onShareRide={() => void handleShareTrip()}
        onTriggerSos={handleSos}
        onOpenSupport={() => router.push("/support")}
        onOpenEmergencyContacts={() => router.push("/safety")}
        onClose={() => setSafetyCenterOpen(false)}
      />

      {/* Live Pickup Location Sharing Toggle Sheet */}
      <RyvvLocationShareModal
        visible={locationShareModalOpen}
        sharingEnabled={shareLiveLocation}
        onConfirmToggle={() => setShareLiveLocation((prev) => !prev)}
        onClose={() => setLocationShareModalOpen(false)}
      />

      {/* Contacting Driver Choice Sheet (Free Private Call vs Regular Phone) */}
      <RyvvContactOptionsModal
        visible={contactModalOpen}
        counterpartyName={assignedDriver?.fullName ?? "your driver"}
        counterpartyRole="driver"
        phoneE164={assignedDriver?.phoneE164}
        onSelectFreeCall={handleStartFreeVoiceCall}
        onSelectRegularCall={() => {
          if (activeTrip) {
            void api
              .logTripCall(activeTrip.id, "CALL_OUTGOING", "Regular phone call")
              .catch(() => undefined);
          }
        }}
        onClose={() => setContactModalOpen(false)}
      />

      {/* Full-Screen RYVV Private Voice Call Overlay */}
      <RyvvVoiceCallModal
        visible={Boolean(voiceCallState)}
        phase={voiceCallState?.phase ?? "OUTGOING_RINGING"}
        tripId={activeTrip?.id ?? null}
        callId={voiceCallState?.callId ?? null}
        isCaller={voiceCallState?.isCaller ?? false}
        counterpartyName={voiceCallState?.name ?? assignedDriver?.fullName ?? "RYVV Driver"}
        counterpartySubtitle="Your driver"
        counterpartyAvatarUrl={voiceCallState?.avatarUrl ?? assignedDriver?.avatarUrl ?? null}
        fallbackPhoneE164={assignedDriver?.phoneE164}
        onAccept={handleAcceptVoiceCall}
        onEnd={handleEndVoiceCall}
      />

      {/* Structured Cancellation Reason Modal */}
      <RyvvCancelReasonModal
        visible={cancelModalOpen}
        busy={busy}
        onSelectReason={(reason) => void handleCancelTrip(reason)}
        onClose={() => setCancelModalOpen(false)}
      />

      {/* Post-Trip 1-5 Star Rating Modal */}
      <RyvvTripRatingModal
        visible={ratingPrompt !== null}
        tripId={ratingPrompt?.tripId ?? null}
        subjectName={ratingPrompt?.driverName ?? "your driver"}
        subjectAvatarUrl={ratingPrompt?.driverAvatarUrl ?? null}
        fareLabel={ratingPrompt?.fareLabel}
        onDone={() => setRatingPrompt(null)}
      />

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
                placeholder="Search Lagos street, estate, or landmark..."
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
                <MapPin size={18} color={theme.brand.velocitySky} />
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
  backFab: {
    width: 44,
    height: 44,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#040814",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5
  },
  mapBeaconBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#040814",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5
  },
  mapSafetyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: "#040814",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5
  },
  mapSafetyPillText: {
    fontSize: 13.5,
    fontWeight: "800"
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    maxHeight: "64%",
    maxWidth: 560,
    width: "100%",
    alignSelf: "center",
    shadowColor: "#040814",
    shadowOpacity: 0.28,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: -8 },
    elevation: 14
  },
  handleRow: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2
  },
  sheetScroll: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 11
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  noticeText: { flex: 1, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  tierGrid: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 6,
    paddingHorizontal: 1
  },
  tierCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    borderWidth: 1.25,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 3
  },
  tierThumb: { width: 60, height: 38 },
  tierLabel: { fontSize: 12.5, fontWeight: "800" },
  tierFare: { fontSize: 13, fontWeight: "800" },
  whereInput: {
    minHeight: 56,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 11
  },
  whereLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  whereValue: { fontSize: 14.5, fontWeight: "800", marginTop: 1 },
  distBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  distPill: { fontSize: 11.5, fontWeight: "700" },
  offerDial: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  dialStepBtn: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  dialStepLabel: { fontSize: 12.5, fontWeight: "800" },
  offerCenter: { alignItems: "center", flex: 1 },
  offerCaption: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1 },
  offerNum: { fontSize: 19, fontWeight: "900", letterSpacing: -0.4 },
  paymentSwitchTrack: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: 1,
    padding: 4
  },
  paymentSegment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  paySegTitle: { fontSize: 13, fontWeight: "800", lineHeight: 16 },
  paySegSub: { fontSize: 10.5, fontWeight: "600", marginTop: 1 },
  activeBody: { gap: 12 },
  activeTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12
  },
  livePillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 3
  },
  radarDot: { width: 7, height: 7, borderRadius: 3.5 },
  liveEyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1 },
  activeHeading: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  activeRoute: { fontSize: 12.5, marginTop: 2 },
  fareBadge: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: "flex-end"
  },
  fareBadgeLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8 },
  activeFare: { fontSize: 18, fontWeight: "900", marginTop: 1 },
  fareBadgeSub: { fontSize: 10, fontWeight: "600", marginTop: 1 },
  estimateAlertBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  retryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  retryChipText: { fontSize: 12, fontWeight: "800" },
  pinRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 12
  },
  pinTitle: { fontSize: 13, fontWeight: "800" },
  pinHint: { fontSize: 12, marginTop: 2 },
  pinDigits: { fontSize: 24, fontWeight: "900", letterSpacing: 4 },
  driverCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12
  },
  driverAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center"
  },
  driverAvatarImg: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2
  },
  driverAvatarText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  driverNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  driverName: { fontSize: 15, fontWeight: "800", flexShrink: 1 },
  driverRating: { fontSize: 12.5, fontWeight: "800" },
  newDriverPill: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 1.5
  },
  newDriverText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.3 },
  driverVeh: { fontSize: 12, marginTop: 1 },
  driverChipsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 },
  plateBadge: {
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2
  },
  plateText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
  etaText: { fontSize: 11.5, fontWeight: "800" },
  commBtns: { flexDirection: "row", gap: 6 },
  commBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  offersList: { gap: 10 },
  waitingText: { fontSize: 13, lineHeight: 19 },
  offerCard: {
    borderRadius: 20,
    borderWidth: 1.25,
    padding: 14,
    gap: 12
  },
  offerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11
  },
  offerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center"
  },
  offerAvatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.8
  },
  offerAvatarText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  offerName: { fontSize: 15, fontWeight: "800", flexShrink: 1 },
  offerMeta: { fontSize: 12.5, marginTop: 2 },
  etaBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4
  },
  etaBadgeText: { fontSize: 11.5, fontWeight: "800" },
  offerFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 11,
    gap: 12
  },
  offerFareLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8 },
  offerFare: { fontSize: 20, fontWeight: "900", letterSpacing: -0.4, marginTop: 1 },
  offerBtnGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  declineOfferBtn: {
    minHeight: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  declineOfferText: { fontSize: 13.5, fontWeight: "700" },
  miniAccept: { minHeight: 42, minWidth: 108, paddingHorizontal: 16 },
  safetyDock: {
    flexDirection: "row",
    gap: 10
  },
  shareTile: {
    flex: 1,
    minHeight: 62,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  safetyTileTitle: { fontSize: 13.5, fontWeight: "800" },
  safetyTileSub: { fontSize: 11.5, marginTop: 1.5 },
  sosTile: {
    minWidth: 122,
    minHeight: 62,
    borderRadius: 18,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9
  },
  sosBeaconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center"
  },
  sosTitle: { fontSize: 14, fontWeight: "900", letterSpacing: 0.6 },
  sosSub: { fontSize: 11, fontWeight: "600", marginTop: 1 },
  cancelRow: {
    alignItems: "center",
    paddingVertical: 6
  },
  cancelText: { fontSize: 13, fontWeight: "700" },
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
