import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  Power,
  RefreshCw,
  X
} from "lucide-react-native";
import {
  formatCommissionPercent,
  formatNgnFromKobo,
  type DriverEarningsBreakdown,
  type ResolvedTripPricingMode,
  type RiderLocationSharePayload,
  type TripCallSignalPayload,
  type TripStateUpdatePayload
} from "@ryvv/shared";
import {
  createIdempotencyKey,
  RyvvApiError,
  RyvvBadge,
  RyvvButton,
  RyvvChatIcon,
  RyvvContactOptionsModal,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvInteractiveMap,
  RyvvMapSonarOverlay,
  RyvvNavArrowIcon,
  RyvvPressableScale,
  RyvvPulseBeacon,
  RyvvScanBar,
  RyvvSheetEntrance,
  RyvvSkeleton,
  RyvvSosBeaconIcon,
  RyvvSteeringIcon,
  RyvvTripChatModal,
  RyvvVoiceCallModal,
  useRyvvAuth,
  useRyvvTheme,
  type ActiveCallPhase,
  type DriverMeResponse,
  type TripRecord
} from "@ryvv/mobile-core";
import { BackgroundLocationDisclosure } from "../../src/components/BackgroundLocationDisclosure";
import {
  setDriverTrackingCadence,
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

const COUNTER_OFFER_STEPS_KOBO = [30_000, 50_000, 100_000] as const;

export default function DriverDispatchScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket, socketConnected } = useRyvvAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<DriverMeResponse | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [showDisclosure, setShowDisclosure] = useState(false);

  const [incomingRequests, setIncomingRequests] = useState<IncomingTripRequest[]>([]);
  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [riderSummary, setRiderSummary] = useState<{ fullName: string; avatarUrl: string | null } | null>(null);
  const [activeRoutePoints, setActiveRoutePoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const [driverCoords, setDriverCoords] = useState<{ lat: number; lng: number }>({
    lat: 6.4478,
    lng: 3.4723
  });
  const [chatOpen, setChatOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [riderLiveCoords, setRiderLiveCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [voiceCallState, setVoiceCallState] = useState<{
    callId: string;
    phase: ActiveCallPhase;
    isCaller: boolean;
    name: string;
    avatarUrl?: string | null;
  } | null>(null);
  const activeTripRef = useRef<TripRecord | null>(null);
  const riderSummaryRef = useRef<{ fullName: string; avatarUrl: string | null } | null>(null);
  useEffect(() => {
    activeTripRef.current = activeTrip;
    if (!activeTrip || activeTrip.status === "IN_PROGRESS") {
      setRiderLiveCoords(null);
    }
  }, [activeTrip]);
  useEffect(() => {
    riderSummaryRef.current = riderSummary;
  }, [riderSummary]);
  const [pickupPinInput, setPickupPinInput] = useState("");
  const [breakdownExpanded, setBreakdownExpanded] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const pinInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const sheetScrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const [sheetHeight, setSheetHeight] = useState(290);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "info" | "err"; text: string } | null>(null);

  const handleSheetLayout = (event: LayoutChangeEvent) => {
    const nextH = Math.round(event.nativeEvent.layout.height);
    if (nextH > 120 && Math.abs(nextH - sheetHeight) > 8) {
      setSheetHeight(nextH);
    }
  };

  /** Fast single-RTT active trip sync (used on Socket.IO ACCEPTED / transitions — skips redundant /drivers/me!) */
  const syncActiveTripOnly = useCallback(async () => {
    try {
      const active = await api.getActiveTrip();
      setActiveTrip(active.activeTrip);
      setRiderSummary(active.riderSummary ?? null);
      setActiveRoutePoints(active.routePoints ?? []);
      if (active.activeTrip) {
        socket.joinTripRoom(active.activeTrip.id);
        setIncomingRequests([]);
      } else if (active.openRequests && active.openRequests.length > 0) {
        setIncomingRequests((prev) => {
          const map = new Map(prev.map((r) => [r.tripId, r]));
          for (const req of active.openRequests!) {
            map.set(req.tripId, req as IncomingTripRequest);
          }
          return Array.from(map.values());
        });
      }
    } catch {
      // ignore offline
    }
  }, [api, socket]);

  const loadDriverState = useCallback(async () => {
    try {
      const [meResult] = await Promise.all([
        api.getDriverProfile().catch((err: unknown) => err),
        syncActiveTripOnly()
      ]);
      if (meResult instanceof RyvvApiError && meResult.code === "DRIVER_PROFILE_NOT_FOUND") {
        setNeedsOnboarding(true);
        setProfile(null);
      } else if (!(meResult instanceof Error)) {
        const me = meResult as DriverMeResponse;
        setProfile(me);
        setNeedsOnboarding(false);
        setIsOnline(me.driver.isOnline);
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [api, syncActiveTripOnly]);

  useEffect(() => {
    void loadDriverState();
  }, [loadDriverState, socketConnected]);

  useFocusEffect(
    useCallback(() => {
      void loadDriverState();
    }, [loadDriverState])
  );

  // Immediately resync state when returning from external Maps turn-by-turn navigation
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void loadDriverState();
      }
    });
    return () => sub.remove();
  }, [loadDriverState]);

  // Auto-dismiss transient cockpit banners cleanly after 3.5 seconds
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 3500);
    return () => clearTimeout(timer);
  }, [banner]);

  // Lift the bottom sheet cleanly above Android/iOS soft keyboards so PIN boxes are never hidden!
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0;
      setKeyboardHeight(h);
      setTimeout(() => sheetScrollRef.current?.scrollToEnd({ animated: true }), 90);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Center Driver map on real live GPS AND keep Redis geo-presence alive while Online
  useEffect(() => {
    if (!isOnline) {
      if (Platform.OS === "web") return;
      let active = true;
      void (async () => {
        try {
          const perm = await Location.getForegroundPermissionsAsync();
          if (perm.status !== "granted") return;
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced
          });
          if (active) {
            setDriverCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          }
        } catch {
          // keep Lagos anchor
        }
      })();
      return () => {
        active = false;
      };
    }

    // While Online: send immediate GPS heartbeat + refresh every 15s so driver NEVER expires out of Redis!
    let active = true;
    const sendHeartbeat = async () => {
      let nextCoords = driverCoords;
      if (Platform.OS !== "web") {
        try {
          const perm = await Location.getForegroundPermissionsAsync();
          if (perm.status === "granted") {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced
            });
            nextCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            if (active) setDriverCoords(nextCoords);
          }
        } catch {
          // use last known coords
        }
      }
      if (!active) return;
      const ping = {
        lat: nextCoords.lat,
        lng: nextCoords.lng,
        timestampMs: Date.now()
      };
      if (socket.raw?.connected) {
        socket.raw.emit("driver:location:ping", ping);
      } else {
        void api.sendLocationPing(ping).catch(() => undefined);
      }
    };

    void sendHeartbeat();
    const timer = setInterval(() => void sendHeartbeat(), 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [api, isOnline, socket, socketConnected]);

  // Adaptive battery-aware GPS cadence: High 4s during active trips, Balanced 10s when waiting
  useEffect(() => {
    if (!isOnline) return;
    void setDriverTrackingCadence(activeTrip ? "ACTIVE_TRIP" : "IDLE");
  }, [activeTrip, isOnline]);

  // Real-time Socket.IO incoming trip requests (with tactile alert burst) & trip transitions
  useEffect(() => {
    const raw = socket.raw;
    if (!raw) return;

    const onTripRequest = (payload: IncomingTripRequest) => {
      if (Platform.OS !== "web") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined
        );
        setTimeout(() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
        }, 220);
      }
      setIncomingRequests((prev) => {
        const filtered = prev.filter((r) => r.tripId !== payload.tripId);
        return [payload, ...filtered];
      });
    };

    const onTripState = (payload: TripStateUpdatePayload) => {
      if (payload.status === "ACCEPTED") {
        // Rider accepted this driver's bid — immediately transition cockpit to Active Trip!
        if (Platform.OS !== "web") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
        }
        setIncomingRequests((prev) => prev.filter((r) => r.tripId !== payload.tripId));
        socket.joinTripRoom(payload.tripId);
        void syncActiveTripOnly();
        return;
      }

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
        setChatOpen(false);
        void syncActiveTripOnly();
      }
    };

    const onOfferRejected = (payload: {
      tripId: string;
      offerId: string;
      offeredFareKobo: number;
      reason?: string;
    }) => {
      setBanner({
        kind: "info",
        text: `Rider declined your ${formatNgnFromKobo(payload.offeredFareKobo)} offer. You can send a lower counter-offer if still open.`
      });
      void syncActiveTripOnly();
    };

    const onRiderLocation = (payload: RiderLocationSharePayload) => {
      const current = activeTripRef.current;
      if (!current || payload.tripId !== current.id) return;
      if (payload.sharing && payload.location) {
        setRiderLiveCoords(payload.location);
      } else {
        setRiderLiveCoords(null);
      }
    };

    const onCallSignal = (payload: TripCallSignalPayload) => {
      const current = activeTripRef.current;
      if (!current || payload.tripId !== current.id) return;
      if (payload.signal === "RINGING") {
        if (Platform.OS !== "web") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined
          );
        }
        setVoiceCallState({
          callId: payload.callId,
          phase: "INCOMING_RINGING",
          isCaller: false,
          name: payload.fromName ?? riderSummaryRef.current?.fullName ?? "Passenger",
          avatarUrl: payload.fromAvatarUrl ?? riderSummaryRef.current?.avatarUrl ?? null
        });
      } else if (payload.signal === "ACCEPTED") {
        setVoiceCallState((prev) =>
          prev && prev.callId === payload.callId ? { ...prev, phase: "CONNECTED" } : prev
        );
      } else if (payload.signal === "DECLINED" || payload.signal === "ENDED") {
        setVoiceCallState((prev) => (prev && prev.callId === payload.callId ? null : prev));
      }
    };

    raw.on("driver:trip:request", onTripRequest);
    raw.on("trip:state:updated", onTripState);
    raw.on("trip:offer:rejected", onOfferRejected);
    raw.on("trip:rider:location", onRiderLocation);
    raw.on("trip:call:signal", onCallSignal);

    return () => {
      raw.off("driver:trip:request", onTripRequest);
      raw.off("trip:state:updated", onTripState);
      raw.off("trip:offer:rejected", onOfferRejected);
      raw.off("trip:rider:location", onRiderLocation);
      raw.off("trip:call:signal", onCallSignal);
    };
  }, [socket, socketConnected, syncActiveTripOnly]);

  /** 1-tap native Google Maps / Apple Maps turn-by-turn navigation ($0 SDK fee) */
  const launchTurnByTurn = (lat: number, lng: number, label: string) => {
    const encodedLabel = encodeURIComponent(label);
    const url =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=d&q=${encodedLabel}`
        : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
    void Linking.openURL(url).catch(() => {
      setBanner({ kind: "err", text: "Could not open maps app on this device." });
    });
  };

  const executeGoOnline = async () => {
    setShowDisclosure(false);
    setBusy(true);
    setBanner(null);
    try {
      let coords = { lat: 6.4478, lng: 3.4723 }; // Lekki Phase 1 anchor fallback
      if (Platform.OS !== "web") {
        const trackingStarted = await startDriverBackgroundTracking("IDLE");
        if (!trackingStarted) {
          setBanner({
            kind: "err",
            text: "Background location permission is required to receive nearby Lagos trip requests."
          });
          return;
        }
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        }).catch(() => null);
        if (loc) {
          coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
          setDriverCoords(coords);
        }
      }

      await api.setDriverAvailability(true, coords);
      setIsOnline(true);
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
      setBanner({ kind: "info", text: "You are OFFLINE. Background location stopped." });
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
        text: `Sent offer of ${formatNgnFromKobo(offeredFareKobo)} to rider.`
      });
    } catch (err) {
      setBanner({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleDeclineRequest = async (req: IncomingTripRequest) => {
    setBusy(true);
    setBanner(null);
    try {
      await api.declineTripRequest(req.tripId);
      setIncomingRequests((prev) => prev.filter((r) => r.tripId !== req.tripId));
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
      setBanner({ kind: "info", text: "Trip accepted! Tap Navigate to head to pickup." });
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
      setBanner({ kind: "info", text: "Rider notified of arrival. Request their 4-digit PIN." });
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
      setBanner({ kind: "info", text: "Trip in progress! Tap Navigate for destination directions." });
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
          text: `EMERGENCY SOS SENT (Ref #${res.incident.id.slice(0, 8)}). Safety Ops alerted.`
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

  const activeNavTarget = activeTrip
    ? activeTrip.status === "IN_PROGRESS"
      ? {
          label: activeTrip.dropoffAddress,
          lat: activeTrip.dropoffLat,
          lng: activeTrip.dropoffLng,
          cta: "Navigate to Dropoff"
        }
      : {
          label: activeTrip.pickupAddress,
          lat: activeTrip.pickupLat,
          lng: activeTrip.pickupLng,
          cta: "Navigate to Pickup"
        }
    : null;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }]}>
      {/* Full-Bleed Edge-to-Edge Midnight Runway Cockpit Map (never collide callout with top HUD!) */}
      <View style={StyleSheet.absoluteFill}>
        <RyvvInteractiveMap
          bottomOverlayInset={sheetHeight}
          showPickupCallout={false}
          riderLiveCoords={
            activeTrip &&
            (activeTrip.status === "ACCEPTED" || activeTrip.status === "DRIVER_ARRIVED")
              ? riderLiveCoords
              : null
          }
          routeCoordinates={activeTrip && activeRoutePoints.length >= 2 ? activeRoutePoints : undefined}
          pickup={
            activeTrip
              ? {
                  name: activeTrip.pickupAddress,
                  address: activeTrip.pickupAddress,
                  lat: activeTrip.pickupLat,
                  lng: activeTrip.pickupLng
                }
              : {
                  name: "Your Location",
                  address: profile?.zone?.name ?? "Lagos Metropolitan",
                  lat: driverCoords.lat,
                  lng: driverCoords.lng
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
              : incomingRequests[0]
                ? {
                    name: incomingRequests[0].dropoffAddress,
                    address: incomingRequests[0].dropoffAddress,
                    lat: incomingRequests[0].dropoff.lat,
                    lng: incomingRequests[0].dropoff.lng
                  }
                : null
          }
        />
      </View>

      {/* Luminous Concentric Radar Sonar When Online & Scanning Lagos */}
      {isOnline && !activeTrip && incomingRequests.length === 0 ? (
        <RyvvMapSonarOverlay bottomInset={sheetHeight} color={theme.brand.velocitySky} />
      ) : null}

      {/* Floating Frosted Driver Status HUD Over Map */}
      <SafeAreaView edges={["top"]} pointerEvents="box-none" style={styles.hudWrap}>
        <View style={styles.hudBar}>
          <View
            style={[
              styles.hudPill,
              {
                backgroundColor: isDark ? "rgba(10, 18, 36, 0.92)" : "rgba(255, 255, 255, 0.95)",
                borderColor: isOnline ? theme.border.brand : theme.border.subtle
              }
            ]}
          >
            {isOnline ? (
              <RyvvPulseBeacon color={theme.semantic.successText} size={8} ringScale={2.6} />
            ) : (
              <View style={[styles.offlineDot, { backgroundColor: theme.text.muted }]} />
            )}
            <View>
              <Text style={[styles.hudTitle, { color: theme.text.primary }]}>
                {isOnline ? "Online" : "Offline"}
              </Text>
              <Text style={[styles.hudSub, { color: theme.text.muted }]}>
                {activeTrip ? "Trip in progress" : "Lagos"}
              </Text>
            </View>
          </View>

          <View style={styles.hudRight}>
            <RyvvPressableScale
              scaleTo={0.9}
              onPress={() => void loadDriverState()}
              accessibilityLabel="Refresh cockpit"
              style={[
                styles.hudIconBtn,
                {
                  backgroundColor: isDark
                    ? "rgba(10, 18, 36, 0.92)"
                    : "rgba(255, 255, 255, 0.95)",
                  borderColor: theme.border.subtle
                }
              ]}
            >
              <RefreshCw size={16} color={theme.text.primary} />
            </RyvvPressableScale>
          </View>
        </View>
      </SafeAreaView>

      {/* Floating Sculpted Bottom Driver Cockpit Sheet (lifts cleanly above soft keyboard!) */}
      <RyvvSheetEntrance
        delay={110}
        onLayout={handleSheetLayout}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.bg.surfaceElevated,
            borderColor: theme.border.subtle,
            bottom: keyboardHeight > 0 ? Math.max(0, keyboardHeight - 54) : 0,
            maxHeight: keyboardHeight > 0 ? "58%" : "64%"
          }
        ]}
      >
        <View style={styles.handleRow}>
          <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
        </View>

        <ScrollView
          ref={sheetScrollRef}
          contentContainerStyle={styles.sheetScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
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
              <Pressable onPress={() => setBanner(null)} hitSlop={10} accessibilityLabel="Dismiss">
                <X size={15} color={theme.text.muted} />
              </Pressable>
            </View>
          ) : null}

          {/* Initial Shimmer Skeleton */}
          {loadingInitial ? (
            <View style={{ gap: 12 }}>
              <RyvvSkeleton width="55%" height={18} borderRadius={8} />
              <RyvvSkeleton width="100%" height={52} borderRadius={26} />
            </View>
          ) : needsOnboarding ? (
            <RyvvFadeSlide distance={12} style={styles.gateBox}>
              <View style={styles.gateHeader}>
                <RyvvIconBadge tone="brand" size={44}>
                  <RyvvSteeringIcon size={22} color={theme.brand.velocitySky} />
                </RyvvIconBadge>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.gateTitle, { color: theme.text.primary }]}>
                    Complete Lagos Vehicle &amp; KYC
                  </Text>
                  <Text style={[styles.gateBody, { color: theme.text.muted }]}>
                    Add your vehicle details and upload your Lagos driver documents to get verified.
                  </Text>
                </View>
              </View>
              <RyvvButton
                label="Start Driver Onboarding"
                onPress={() => router.push("/(tabs)/kyc")}
              />
            </RyvvFadeSlide>
          ) : activeTrip ? (
            /* ACTIVE TRIP DRIVER COMMAND CENTER — Clean Hierarchy, Zero Clipping, Bottom Action Dock */
            <RyvvFadeSlide key={`trip-${activeTrip.status}`} distance={14} style={styles.activeBox}>
              {/* Header: Live Status + Full Readable Address + Crisp Fare Capsule */}
              <View style={styles.tripTopRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.liveLabelRow}>
                    <RyvvPulseBeacon color={theme.brand.velocitySky} size={7} ringScale={2.4} />
                    <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                      {activeTrip.status === "ACCEPTED"
                        ? "HEAD TO PICKUP"
                        : activeTrip.status === "DRIVER_ARRIVED"
                          ? "AT PICKUP · VERIFY PIN"
                          : "TRIP IN PROGRESS"}
                    </Text>
                  </View>
                  <Text style={[styles.tripDest, { color: theme.text.primary }]} numberOfLines={2}>
                    {activeTrip.status === "IN_PROGRESS"
                      ? activeTrip.dropoffAddress
                      : activeTrip.pickupAddress}
                  </Text>
                  <Text style={[styles.tripSub, { color: theme.text.muted }]} numberOfLines={1}>
                    {riderSummary ? `${riderSummary.fullName} · ` : ""}
                    {activeTrip.status === "IN_PROGRESS"
                      ? `From ${activeTrip.pickupAddress}`
                      : `To ${activeTrip.dropoffAddress}`}
                  </Text>
                </View>

                <View
                  style={[
                    styles.fareCapsule,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.fareCapsuleLabel, { color: theme.text.muted }]}>
                    {activeTrip.paymentMethod === "CARD" ? "PAYSTACK" : "CASH"}
                  </Text>
                  <Text style={[styles.fareCapsuleVal, { color: theme.text.primary }]}>
                    {formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)}
                  </Text>
                </View>
              </View>

              {/* 1-Tap Turn-by-Turn Navigation Launcher ($0 SDK Cost) */}
              {activeNavTarget ? (
                <RyvvPressableScale
                  scaleTo={0.975}
                  onPress={() =>
                    launchTurnByTurn(activeNavTarget.lat, activeNavTarget.lng, activeNavTarget.label)
                  }
                  style={[
                    styles.navLaunchBtn,
                    {
                      backgroundColor: isDark
                        ? "rgba(24, 160, 251, 0.14)"
                        : theme.bg.subtleTint,
                      borderColor: theme.border.brand
                    }
                  ]}
                >
                  <RyvvIconBadge tone="brand" size={34}>
                    <RyvvNavArrowIcon size={17} color={theme.brand.velocitySky} filled />
                  </RyvvIconBadge>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.navLaunchTitle, { color: theme.text.primary }]}>
                      {activeNavTarget.cta}
                    </Text>
                    <Text style={[styles.navLaunchSub, { color: theme.text.muted }]}>
                      Turn-by-turn directions in Google Maps
                    </Text>
                  </View>
                  <ExternalLink size={16} color={theme.text.brandAccent} />
                </RyvvPressableScale>
              ) : null}

              {/* Smart Collapsible Earnings Breakdown (compact during PIN entry so nothing clips!) */}
              {activeTrip.driverNetKobo != null ? (
                <Pressable
                  onPress={() => setBreakdownExpanded((v) => !v)}
                  style={[
                    styles.breakdownBox,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <View style={styles.breakdownHeaderRow}>
                    <View>
                      <Text style={[styles.breakdownMiniLabel, { color: theme.text.muted }]}>
                        YOUR ESTIMATED NET
                      </Text>
                      <Text style={[styles.breakdownNetVal, { color: theme.semantic.successText }]}>
                        {formatNgnFromKobo(activeTrip.driverNetKobo)}
                      </Text>
                    </View>
                    <View style={styles.breakdownToggleChip}>
                      <Text style={[styles.breakdownToggleText, { color: theme.text.secondary }]}>
                        {breakdownExpanded || activeTrip.status !== "DRIVER_ARRIVED"
                          ? "Details"
                          : "Breakdown"}
                      </Text>
                      {breakdownExpanded || activeTrip.status !== "DRIVER_ARRIVED" ? (
                        <ChevronUp size={15} color={theme.text.muted} />
                      ) : (
                        <ChevronDown size={15} color={theme.text.muted} />
                      )}
                    </View>
                  </View>

                  {breakdownExpanded || activeTrip.status !== "DRIVER_ARRIVED" ? (
                    <View style={[styles.breakdownBody, { borderTopColor: theme.border.subtle }]}>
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
                          Commission{" "}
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
                          Lagos Road Levy
                        </Text>
                        <Text style={[styles.breakdownVal, { color: theme.text.muted }]}>
                          -{formatNgnFromKobo(activeTrip.stateLevyKobo ?? 0)}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}

              {/* Primary FSM Step CTA */}
              {activeTrip.status === "ACCEPTED" ? (
                <RyvvButton
                  label="I've Arrived at Pickup"
                  loading={busy}
                  onPress={() => void handleArrive()}
                  leftIcon={<CheckCircle2 size={17} color={theme.text.onBrand} />}
                />
              ) : null}

              {activeTrip.status === "DRIVER_ARRIVED" ? (
                <View style={styles.fsmStack}>
                  <View style={styles.pinLabelRow}>
                    <KeyRound size={14} color={theme.brand.velocitySky} />
                    <Text style={[styles.eyebrow, { color: theme.text.secondary }]}>
                      RIDER&apos;S 4-DIGIT PICKUP PIN
                    </Text>
                  </View>

                  {/* 4 Crisp Individual Sculpted PIN Boxes */}
                  <Pressable
                    onPress={() => pinInputRef.current?.focus()}
                    style={styles.pinBoxesRow}
                  >
                    {[0, 1, 2, 3].map((idx) => {
                      const ch = pickupPinInput[idx] ?? "";
                      const active = pickupPinInput.length === idx;
                      return (
                        <View
                          key={`pin-${idx}`}
                          style={[
                            styles.pinBox,
                            {
                              backgroundColor: theme.bg.surface,
                              borderColor: active
                                ? theme.brand.velocitySky
                                : ch
                                  ? theme.border.brand
                                  : theme.border.strong,
                              borderWidth: active ? 2 : 1.5
                            }
                          ]}
                        >
                          <Text style={[styles.pinBoxDigit, { color: theme.text.primary }]}>
                            {ch || "•"}
                          </Text>
                        </View>
                      );
                    })}
                    <TextInput
                      ref={pinInputRef}
                      value={pickupPinInput}
                      onFocus={() =>
                        setTimeout(() => sheetScrollRef.current?.scrollToEnd({ animated: true }), 120)
                      }
                      onChangeText={(t) => setPickupPinInput(t.replace(/\D/g, "").slice(0, 4))}
                      keyboardType="number-pad"
                      maxLength={4}
                      style={styles.pinHiddenInput}
                      caretHidden
                    />
                  </Pressable>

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
                      ? `Complete · Collect ${formatNgnFromKobo(activeTrip.agreedFareKobo ?? activeTrip.proposedFareKobo)}`
                      : "Complete Trip & Settle Earnings"
                  }
                  loading={busy}
                  onPress={() => void handleCompleteTrip()}
                />
              ) : null}

              {/* Dedicated Balanced Bottom Action Dock: Message Rider + Emergency SOS */}
              <View style={styles.driverActionDock}>
                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  scaleTo={0.97}
                  onPress={() => setChatOpen(true)}
                  accessibilityLabel="Message rider"
                  style={[
                    styles.chatDockTile,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <RyvvIconBadge tone="brand" size={38}>
                    <RyvvChatIcon size={19} color={theme.brand.velocitySky} filled />
                  </RyvvIconBadge>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[styles.dockTileTitle, { color: theme.text.primary }]}
                      numberOfLines={1}
                    >
                      Message {riderSummary?.fullName?.split(/\s+/)[0] ?? "Rider"}
                    </Text>
                    <Text style={[styles.dockTileSub, { color: theme.text.muted }]} numberOfLines={1}>
                      Private in-trip chat
                    </Text>
                  </View>
                </RyvvPressableScale>

                <RyvvPressableScale
                  haptic="light"
                  onPress={handleSos}
                  accessibilityLabel="Trigger Emergency SOS"
                  style={[
                    styles.sosDockTile,
                    {
                      backgroundColor: isDark ? "#2A1219" : "#FEF2F2",
                      borderColor: isDark ? "rgba(248, 113, 113, 0.45)" : "#FCA5A5"
                    }
                  ]}
                >
                  <View style={styles.sosIconCircle}>
                    <RyvvSosBeaconIcon size={18} color="#FFFFFF" />
                  </View>
                  <View>
                    <Text style={[styles.sosText, { color: theme.semantic.dangerText }]}>SOS</Text>
                    <Text style={[styles.dockTileSub, { color: theme.text.muted }]}>Alert Ops</Text>
                  </View>
                </RyvvPressableScale>
              </View>

              {activeTrip.status === "ACCEPTED" ? (
                <Pressable
                  disabled={busy}
                  onPress={() => void handleCancelPreArrival()}
                  style={styles.cancelRow}
                >
                  <Text style={[styles.cancelText, { color: theme.text.muted }]}>
                    Cancel &amp; reassign trip
                  </Text>
                </Pressable>
              ) : null}
            </RyvvFadeSlide>
          ) : incomingRequests.length > 0 ? (
            /* LIVE INCOMING RIDE REQUESTS — State-of-the-Art RYVV v3 Dispatch Card */
            <RyvvFadeSlide distance={16} style={{ gap: 12 }}>
              <View style={styles.reqHeadRow}>
                <View style={styles.liveLabelRow}>
                  <RyvvPulseBeacon color={theme.brand.velocitySky} size={8} ringScale={2.6} />
                  <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                    INCOMING REQUEST ({incomingRequests.length})
                  </Text>
                </View>
              </View>

              {incomingRequests.map((req) => (
                <View
                  key={req.tripId}
                  style={[
                    styles.reqCard,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.brand }
                  ]}
                >
                  {/* Top Fare & Net Earnings Header */}
                  <View style={styles.reqHeaderStrip}>
                    <View style={styles.reqMetaPills}>
                      <RyvvBadge
                        label={req.pricingMode === "BIDDING" ? "Fair Bid" : "Fixed Fare"}
                        tone="brand"
                      />
                      <Text style={[styles.reqDistText, { color: theme.text.muted }]}>
                        {(req.distanceMeters / 1000).toFixed(1)} km
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.reqFare, { color: theme.text.primary }]}>
                        {formatNgnFromKobo(req.proposedFareKobo)}
                      </Text>
                      {req.earningsBreakdown ? (
                        <View
                          style={[
                            styles.netPill,
                            {
                              backgroundColor: theme.semantic.successBg,
                              borderColor: theme.semantic.successBorder
                            }
                          ]}
                        >
                          <Text style={[styles.reqNet, { color: theme.semantic.successText }]}>
                            Your Net {formatNgnFromKobo(req.earningsBreakdown.driverNetKobo)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {/* Route Timeline (Pickup -> Dropoff) */}
                  <View
                    style={[
                      styles.reqRouteBox,
                      { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                    ]}
                  >
                    <View style={styles.reqTimelineDots}>
                      <View
                        style={[styles.reqDotPickup, { borderColor: theme.brand.velocitySky }]}
                      />
                      <View
                        style={[styles.reqDotConnector, { backgroundColor: theme.border.strong }]}
                      />
                      <View style={[styles.reqDotDrop, { backgroundColor: theme.text.primary }]} />
                    </View>
                    <View style={{ flex: 1, gap: 10 }}>
                      <View>
                        <Text style={[styles.reqRouteMicro, { color: theme.text.muted }]}>
                          PICKUP
                        </Text>
                        <Text
                          style={[styles.reqAddr, { color: theme.text.secondary }]}
                          numberOfLines={2}
                        >
                          {req.pickupAddress}
                        </Text>
                      </View>
                      <View>
                        <Text style={[styles.reqRouteMicro, { color: theme.brand.velocitySky }]}>
                          DESTINATION
                        </Text>
                        <Text
                          style={[styles.reqDrop, { color: theme.text.primary }]}
                          numberOfLines={2}
                        >
                          {req.dropoffAddress}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Primary Full-Width RYVV Gradient Accept + Decline Row */}
                  <View style={styles.reqPrimaryRow}>
                    <RyvvPressableScale
                      scaleTo={0.94}
                      disabled={busy}
                      onPress={() => void handleDeclineRequest(req)}
                      accessibilityRole="button"
                      accessibilityLabel="Decline ride request"
                      style={[
                        styles.reqDeclineBtn,
                        {
                          backgroundColor: theme.bg.canvas,
                          borderColor: theme.border.strong,
                          opacity: busy ? 0.5 : 1
                        }
                      ]}
                    >
                      <Text style={[styles.reqDeclineText, { color: theme.text.secondary }]}>
                        Decline
                      </Text>
                    </RyvvPressableScale>
                    <View style={{ flex: 1 }}>
                      <RyvvButton
                        label={`Accept · ${formatNgnFromKobo(req.proposedFareKobo)}`}
                        loading={busy}
                        onPress={() =>
                          req.pricingMode === "FIXED"
                            ? void handleAcceptFixed(req)
                            : void handleSendOffer(req, 0)
                        }
                      />
                    </View>
                  </View>

                  {/* Sculpted Secondary Counter-Offer Row (inDrive Bidding Mode) */}
                  {req.pricingMode === "BIDDING" ? (
                    <View style={{ gap: 7 }}>
                      <Text style={[styles.counterCaption, { color: theme.text.muted }]}>
                        OR COUNTER-OFFER
                      </Text>
                      <View style={styles.bidRow}>
                        {COUNTER_OFFER_STEPS_KOBO.map((delta) => (
                          <RyvvPressableScale
                            key={delta}
                            containerStyle={{ flex: 1 }}
                            scaleTo={0.94}
                            disabled={busy}
                            onPress={() => void handleSendOffer(req, delta)}
                            style={[
                              styles.bidChip,
                              {
                                backgroundColor: theme.bg.canvas,
                                borderColor: theme.border.strong
                              }
                            ]}
                          >
                            <Text style={[styles.bidChipDelta, { color: theme.text.brandAccent }]}>
                              +₦{(delta / 100).toLocaleString("en-NG")}
                            </Text>
                            <Text style={[styles.bidChipTotal, { color: theme.text.primary }]}>
                              {formatNgnFromKobo(req.proposedFareKobo + delta)}
                            </Text>
                          </RyvvPressableScale>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </RyvvFadeSlide>
          ) : (
            /* IDLE ONLINE / OFFLINE OR GUIDED VERIFICATION CONSOLE */
            <RyvvFadeSlide
              key={needsOnboarding ? "onboard" : isOnline ? "online" : "offline"}
              distance={12}
              style={{ gap: 12 }}
            >
              {needsOnboarding || !profile ? (
                <>
                  <View style={styles.badgeRow}>
                    <RyvvBadge label="Step 1 of 2 · Vehicle Setup" tone="brand" />
                  </View>
                  <Text style={[styles.idleHeading, { color: theme.text.primary }]}>
                    Complete your driver setup
                  </Text>
                  <Text style={[styles.idleSub, { color: theme.text.muted }]}>
                    Register your vehicle and upload your Lagos verification documents before going
                    online to accept trips.
                  </Text>
                  <RyvvButton
                    label="Start Driver Verification"
                    onPress={() => router.push("/(tabs)/kyc")}
                  />
                </>
              ) : profile.driver.status !== "APPROVED" ? (
                <>
                  <View style={styles.badgeRow}>
                    <RyvvBadge
                      label={
                        profile.driver.status === "UNDER_REVIEW"
                          ? "Verification Under Review"
                          : profile.driver.status === "SUSPENDED"
                            ? "Account Suspended"
                            : "Step 2 of 2 · Documents Needed"
                      }
                      tone={statusTone}
                    />
                    {profile.vehicles[0] ? (
                      <Text style={[styles.plateMini, { color: theme.text.muted }]}>
                        {profile.vehicles[0].plateNumber}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.idleHeading, { color: theme.text.primary }]}>
                    {profile.driver.status === "UNDER_REVIEW"
                      ? "We’re reviewing your documents"
                      : "Finish your Lagos verification"}
                  </Text>
                  <Text style={[styles.idleSub, { color: theme.text.muted }]}>
                    {profile.driver.status === "UNDER_REVIEW"
                      ? "Our Lagos operations team is inspecting your uploads. You’ll be notified as soon as your account is cleared to drive."
                      : `Upload your required Lagos compliance documents (${
                          profile.kycChecklist.filter((d) => d.status !== "MISSING").length
                        }/${profile.kycChecklist.length} uploaded) to unlock live rides.`}
                  </Text>
                  <RyvvButton
                    label={
                      profile.driver.status === "UNDER_REVIEW"
                        ? "View Verification Status"
                        : "Complete KYC Verification"
                    }
                    variant={profile.driver.status === "UNDER_REVIEW" ? "secondary" : "primary"}
                    onPress={() => router.push("/(tabs)/kyc")}
                  />
                </>
              ) : (
                <>
                  <View style={styles.idleTop}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={styles.badgeRow}>
                        <RyvvBadge label="Verified Driver" tone="success" />
                        {profile.vehicles[0] ? (
                          <Text style={[styles.plateMini, { color: theme.text.muted }]}>
                            {profile.vehicles[0].plateNumber}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.idleHeading, { color: theme.text.primary }]}>
                        {isOnline ? "You're online" : "Ready to drive?"}
                      </Text>
                      <Text style={[styles.idleSub, { color: theme.text.muted }]}>
                        {isOnline
                          ? "You'll get an instant alert as soon as a nearby rider requests a trip."
                          : "Go online to receive nearby ride requests in Lagos."}
                      </Text>
                    </View>
                  </View>

                  {isOnline ? (
                    <RyvvScanBar
                      color={theme.brand.velocitySky}
                      trackColor={theme.bg.subtleTint}
                      height={3.5}
                    />
                  ) : null}

                  <RyvvButton
                    label={isOnline ? "Go Offline" : "Go Online Now"}
                    variant={isOnline ? "danger" : "primary"}
                    loading={busy}
                    onPress={() => void handleToggleAvailability()}
                    leftIcon={<Power size={17} color={theme.text.onBrand} />}
                  />
                </>
              )}
            </RyvvFadeSlide>
          )}
        </ScrollView>
      </RyvvSheetEntrance>

      <RyvvTripChatModal
        visible={chatOpen}
        tripId={activeTrip?.id ?? null}
        counterpartyName={riderSummary?.fullName ?? "Passenger"}
        counterpartyAvatarUrl={riderSummary?.avatarUrl ?? null}
        role="DRIVER"
        onPressCall={
          activeTrip
            ? () => {
                setChatOpen(false);
                setContactModalOpen(true);
              }
            : undefined
        }
        onClose={() => setChatOpen(false)}
      />

      <RyvvContactOptionsModal
        visible={contactModalOpen}
        counterpartyName={riderSummary?.fullName ?? "Passenger"}
        counterpartyRole="rider"
        onSelectFreeCall={() => {
          if (!activeTrip) return;
          const callId = createIdempotencyKey();
          setVoiceCallState({
            callId,
            phase: "OUTGOING_RINGING",
            isCaller: true,
            name: riderSummary?.fullName ?? "Passenger",
            avatarUrl: riderSummary?.avatarUrl ?? null
          });
          socket.emitCallSignal({
            tripId: activeTrip.id,
            callId,
            signal: "RINGING",
            timestampMs: Date.now()
          });
          void api
            .logTripCall(activeTrip.id, "CALL_OUTGOING", "Free private call")
            .catch(() => undefined);
        }}
        onSelectRegularCall={() => undefined}
        onClose={() => setContactModalOpen(false)}
      />

      <RyvvVoiceCallModal
        visible={Boolean(voiceCallState)}
        phase={voiceCallState?.phase ?? "OUTGOING_RINGING"}
        tripId={activeTrip?.id ?? null}
        callId={voiceCallState?.callId ?? null}
        isCaller={voiceCallState?.isCaller ?? false}
        counterpartyName={voiceCallState?.name ?? riderSummary?.fullName ?? "Passenger"}
        counterpartySubtitle="Your passenger"
        counterpartyAvatarUrl={voiceCallState?.avatarUrl ?? riderSummary?.avatarUrl ?? null}
        onAccept={() => {
          if (!activeTrip || !voiceCallState) return;
          setVoiceCallState((prev) => (prev ? { ...prev, phase: "CONNECTED" } : null));
          socket.emitCallSignal({
            tripId: activeTrip.id,
            callId: voiceCallState.callId,
            signal: "ACCEPTED",
            timestampMs: Date.now()
          });
        }}
        onEnd={() => {
          if (activeTrip && voiceCallState) {
            socket.emitCallSignal({
              tripId: activeTrip.id,
              callId: voiceCallState.callId,
              signal: voiceCallState.phase === "INCOMING_RINGING" ? "DECLINED" : "ENDED",
              timestampMs: Date.now()
            });
          }
          setVoiceCallState(null);
        }}
      />

      <BackgroundLocationDisclosure
        visible={showDisclosure}
        onDecline={() => setShowDisclosure(false)}
        onAgree={() => void executeGoOnline()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hudWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 12,
    paddingHorizontal: 14,
    paddingTop: 8
  },
  hudBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  hudPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: "#040814",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5
  },
  offlineDot: { width: 8, height: 8, borderRadius: 4 },
  hudTitle: { fontSize: 13.5, fontWeight: "800" },
  hudSub: { fontSize: 11, fontWeight: "600" },
  hudRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  ratingPill: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9
  },
  ratingText: { fontSize: 13, fontWeight: "800" },
  hudIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "62%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    shadowColor: "#040814",
    shadowOpacity: 0.28,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: -8 },
    elevation: 18
  },
  handleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  handle: { width: 42, height: 4, borderRadius: 2 },
  sheetScroll: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 20,
    gap: 12
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  bannerText: { flex: 1, fontSize: 12.5, fontWeight: "700", lineHeight: 17 },
  gateBox: { gap: 14 },
  gateHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  gateTitle: { fontSize: 16.5, fontWeight: "800" },
  gateBody: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  activeBox: { gap: 12 },
  tripTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  liveLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 3 },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1 },
  tripDest: { fontSize: 17.5, fontWeight: "800", letterSpacing: -0.3, lineHeight: 22 },
  tripSub: { fontSize: 12.5, fontWeight: "600", marginTop: 3 },
  fareCapsule: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: "flex-end"
  },
  fareCapsuleLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8 },
  fareCapsuleVal: { fontSize: 17, fontWeight: "900", marginTop: 1 },
  sosIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center"
  },
  sosText: { fontSize: 13.5, fontWeight: "900", letterSpacing: 0.4 },
  navLaunchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  navLaunchTitle: { fontSize: 14, fontWeight: "800" },
  navLaunchSub: { fontSize: 11.5, marginTop: 1 },
  breakdownBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 8
  },
  breakdownHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  breakdownMiniLabel: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.9 },
  breakdownToggleChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  breakdownToggleText: { fontSize: 12, fontWeight: "700" },
  breakdownBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 6
  },
  breakdownRow: { flexDirection: "row", justifyContent: "space-between" },
  breakdownLabel: { fontSize: 12.5, fontWeight: "600" },
  breakdownVal: { fontSize: 12.5, fontWeight: "700" },
  breakdownNetVal: { fontSize: 18, fontWeight: "900", marginTop: 1 },
  fsmStack: { gap: 10 },
  pinLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  pinBoxesRow: {
    flexDirection: "row",
    gap: 10,
    position: "relative"
  },
  pinBox: {
    flex: 1,
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  pinBoxDigit: { fontSize: 23, fontWeight: "900" },
  pinHiddenInput: {
    position: "absolute",
    inset: 0,
    opacity: 0.01
  },
  driverActionDock: {
    flexDirection: "row",
    gap: 10
  },
  chatDockTile: {
    flex: 1,
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  sosDockTile: {
    minWidth: 116,
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1.5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 9
  },
  dockTileTitle: { fontSize: 13.5, fontWeight: "800" },
  dockTileSub: { fontSize: 11, fontWeight: "600", marginTop: 1 },
  cancelRow: { alignItems: "center", paddingVertical: 4 },
  cancelText: { fontSize: 13, fontWeight: "700" },
  reqHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  reqCard: { borderRadius: 22, borderWidth: 1.25, padding: 15, gap: 13 },
  reqHeaderStrip: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10
  },
  reqMetaPills: { flexDirection: "row", alignItems: "center", gap: 8 },
  reqDistText: { fontSize: 12.5, fontWeight: "700" },
  reqFare: { fontSize: 22, fontWeight: "900", letterSpacing: -0.5 },
  netPill: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    marginTop: 4
  },
  reqNet: { fontSize: 11, fontWeight: "800" },
  reqRouteBox: {
    flexDirection: "row",
    gap: 11,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12
  },
  reqTimelineDots: { alignItems: "center", paddingTop: 5, width: 12 },
  reqDotPickup: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 2.5 },
  reqDotConnector: { width: 2, flex: 1, minHeight: 20, marginVertical: 3 },
  reqDotDrop: { width: 9, height: 9, borderRadius: 2 },
  reqRouteMicro: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.9 },
  reqAddr: { fontSize: 13.5, fontWeight: "700", marginTop: 2, lineHeight: 18.5 },
  reqDrop: { fontSize: 15.5, fontWeight: "800", marginTop: 2, lineHeight: 20.5 },
  counterCaption: { fontSize: 10, fontWeight: "800", letterSpacing: 1, textAlign: "center" },
  reqPrimaryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  reqDeclineBtn: {
    minHeight: 50,
    borderRadius: 25,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  reqDeclineText: { fontSize: 13.5, fontWeight: "700" },
  bidRow: { flexDirection: "row", gap: 8 },
  bidChip: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 6,
    gap: 1
  },
  bidChipDelta: { fontSize: 11, fontWeight: "800" },
  bidChipTotal: { fontSize: 13.5, fontWeight: "900" },
  idleTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  plateMini: { fontSize: 12, fontWeight: "700" },
  idleHeading: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4, marginTop: 2 },
  idleSub: { fontSize: 12.5, lineHeight: 18 },
  warnBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  warnText: { flex: 1, fontSize: 12.5, lineHeight: 17 }
});
