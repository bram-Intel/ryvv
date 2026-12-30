import { useCallback, useMemo, useRef, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import {
  CalendarClock,
  ChevronRight,
  Plane,
  Search,
  Tag,
  X
} from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  getCityLandmarks,
  RyvvButton,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvPinIcon,
  RyvvPressableScale,
  RyvvPullToRefreshScrollView,
  RyvvPulseBeacon,
  RyvvSkeleton,
  useRyvvAuth,
  useRyvvTheme,
  type TripRecord
} from "@ryvv/mobile-core";
import { RIDER_FLEET_ICONS, RIDER_ILLUSTRATIONS } from "../../src/assets";

function ServiceTileImage({ source }: { source?: ImageSourcePropType }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <View style={styles.serviceImgWrap}>
      {!loaded ? (
        <View style={styles.serviceImgSkeleton}>
          <RyvvSkeleton width={56} height={38} borderRadius={12} />
        </View>
      ) : null}
      <Image
        source={source}
        style={[styles.serviceImg, !loaded && { opacity: 0 }]}
        resizeMode="contain"
        onLoadEnd={() => setLoaded(true)}
      />
    </View>
  );
}

function getTimeGreeting(fullName?: string | null): string {
  const hour = new Date().getHours();
  const base =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? `${base}, ${first}.` : "Great to see you.";
}

export default function RiderHomeHubScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { session, api } = useRyvvAuth();
  const router = useRouter();

  const citySlug = "lagos" as const;
  const [showPromoPill, setShowPromoPill] = useState(true);
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [promoApplied, setPromoApplied] = useState(false);
  const [activeTrip, setActiveTrip] = useState<TripRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const hasFocusedOnceRef = useRef(false);

  const landmarks = useMemo(() => getCityLandmarks(citySlug), [citySlug]);

  const checkActiveTrip = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const res = await api.getActiveTrip();
      setActiveTrip((prev) => {
        const next = res.activeTrip;
        if (!prev && !next) return prev;
        if (prev && next && prev.id === next.id && prev.status === next.status) {
          return prev;
        }
        return next;
      });
    } catch {
      // ignore offline
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      // Avoid double-replaying entrance animations on initial mount (0 -> 1 flicker)
      if (hasFocusedOnceRef.current) {
        setFocusTick((t) => t + 1);
      } else {
        hasFocusedOnceRef.current = true;
      }
      void checkActiveTrip();
    }, [checkActiveTrip])
  );

  const openBooking = (destId?: string) => {
    router.push({
      pathname: "/book",
      params: { city: citySlug, ...(destId ? { destId } : {}) }
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={() => void checkActiveTrip(true)}
        contentContainerStyle={styles.scroll}
      >
        {/* Active Trip Quick Return Banner */}
        {activeTrip ? (
          <Pressable
            onPress={() => router.push("/book")}
            style={[styles.activeTripStrip, { backgroundColor: theme.brand.primary }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.activeStripLabel}>ACTIVE TRIP IN PROGRESS</Text>
              <Text style={styles.activeStripDest} numberOfLines={1}>
                To {activeTrip.dropoffAddress}
              </Text>
            </View>
            <ChevronRight size={20} color="#FFFFFF" />
          </Pressable>
        ) : null}

        {/* Dismissible Calm Promo Pill (Bolt-inspired) */}
        {showPromoPill ? (
          <Pressable
            onPress={() => setPromoModalOpen(true)}
            style={[
              styles.promoBanner,
              {
                backgroundColor: isDark ? "rgba(11, 79, 217, 0.16)" : "#EEF4FF",
                borderColor: theme.border.brand
              }
            ]}
          >
            <View style={[styles.promoIconCircle, { backgroundColor: theme.brand.primary }]}>
              <Tag size={17} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.promoTitle, { color: theme.text.primary }]}>
                {promoApplied ? "20% off applied to next 2 rides" : "20% off your first 2 rides"}
              </Text>
              <Text style={[styles.promoSub, { color: theme.text.secondary }]}>
                {promoApplied ? "Discount active at checkout" : "View details"}
              </Text>
            </View>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                setShowPromoPill(false);
              }}
              hitSlop={10}
              accessibilityLabel="Dismiss promotion"
            >
              <X size={18} color={theme.text.muted} />
            </Pressable>
          </Pressable>
        ) : null}

        {/* Warm Greeting + Live Pulsing Lagos Indicator */}
        <RyvvFadeSlide triggerKey={focusTick} delay={50} distance={18} style={styles.greetingRow}>
          <Text style={[styles.greeting, { color: theme.text.primary }]}>
            {getTimeGreeting(session?.user.fullName)}
          </Text>

          <View
            style={[
              styles.cityChip,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <RyvvPulseBeacon color={theme.brand.velocitySky} size={7} ringScale={2.6} />
            <Text style={[styles.cityChipText, { color: theme.text.primary }]}>Lagos</Text>
          </View>
        </RyvvFadeSlide>

        {/* 3 Crisp 3D Service Tiles with Tactile Spring Press */}
        <RyvvFadeSlide triggerKey={focusTick} delay={130} distance={22} style={styles.serviceGrid}>
          <RyvvPressableScale
            containerStyle={{ flex: 1 }}
            onPress={() => openBooking()}
            style={[
              styles.serviceTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={[styles.promoCornerDot, { backgroundColor: theme.brand.primary }]}>
              <Tag size={10} color="#FFFFFF" />
            </View>
            <ServiceTileImage source={RIDER_FLEET_ICONS.GO} />
            <Text style={[styles.serviceTitle, { color: theme.text.primary }]}>Rides</Text>
            <Text style={[styles.serviceSub, { color: theme.text.muted }]} numberOfLines={1}>
              Let&apos;s get moving
            </Text>
          </RyvvPressableScale>

          <RyvvPressableScale
            containerStyle={{ flex: 1 }}
            onPress={() => openBooking()}
            style={[
              styles.serviceTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <ServiceTileImage source={RIDER_FLEET_ICONS.EXECUTIVE} />
            <Text style={[styles.serviceTitle, { color: theme.text.primary }]}>Executive</Text>
            <Text style={[styles.serviceSub, { color: theme.text.muted }]} numberOfLines={1}>
              Airport &amp; VIP
            </Text>
          </RyvvPressableScale>

          <RyvvPressableScale
            containerStyle={{ flex: 1 }}
            onPress={() => setPromoModalOpen(false)}
            style={[
              styles.serviceTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, opacity: 0.78 }
            ]}
          >
            <ServiceTileImage source={RIDER_FLEET_ICONS.DELIVERY} />
            <Text style={[styles.serviceTitle, { color: theme.text.primary }]}>Delivery</Text>
            <Text style={[styles.serviceSub, { color: theme.text.muted }]} numberOfLines={1}>
              Coming soon
            </Text>
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Tactile "Where to?" Search Bar */}
        <RyvvFadeSlide triggerKey={focusTick} delay={210} distance={20}>
          <RyvvPressableScale
            onPress={() => openBooking()}
            style={[
              styles.whereToBar,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Search size={20} color={theme.text.brandAccent} />
            <Text style={[styles.whereToText, { color: theme.text.primary }]}>Where to?</Text>
            <View
              style={[
                styles.laterPill,
                { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
              ]}
            >
              <CalendarClock size={14} color={theme.text.primary} />
              <Text style={[styles.laterText, { color: theme.text.primary }]}>Now</Text>
            </View>
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Popular Destinations List with Staggered Reveal */}
        <RyvvFadeSlide triggerKey={focusTick} delay={280} distance={20} style={styles.destList}>
          {landmarks.slice(0, 5).map((lm) => {
            const isAirport = lm.name.toLowerCase().includes("airport");
            return (
              <RyvvPressableScale
                key={lm.id}
                scaleTo={0.985}
                onPress={() => openBooking(lm.id)}
                style={[styles.destRow, { borderBottomColor: theme.border.subtle }]}
              >
                <RyvvIconBadge tone={isAirport ? "brand" : "neutral"} size={40}>
                  {isAirport ? (
                    <Plane size={18} color={theme.text.brandAccent} />
                  ) : (
                    <RyvvPinIcon size={18} color={theme.text.secondary} />
                  )}
                </RyvvIconBadge>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.destTitle, { color: theme.text.primary }]} numberOfLines={1}>
                    {lm.name}
                  </Text>
                  <Text style={[styles.destAddr, { color: theme.text.muted }]} numberOfLines={1}>
                    {lm.address}
                  </Text>
                </View>

                <ChevronRight size={16} color={theme.text.muted} />
              </RyvvPressableScale>
            );
          })}
        </RyvvFadeSlide>

        {/* Upcoming Super-App Preview Row (Flights & Logistics) */}
        <View
          style={[
            styles.roadmapRow,
            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
          ]}
        >
          <Image
            source={RIDER_FLEET_ICONS.FLIGHTS}
            style={styles.roadmapIcon}
            resizeMode="contain"
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.roadmapTitle, { color: theme.text.primary }]}>
              RYVV Flights &amp; Logistics
            </Text>
            <Text style={[styles.roadmapSub, { color: theme.text.muted }]}>
              Airport transfers, domestic flights, and business freight — launching next.
            </Text>
          </View>
        </View>
      </RyvvPullToRefreshScrollView>

      {/* Rich Promo Details Bottom Sheet Modal (matching Screenshot 12 in RYVV Electric Blue) */}
      <Modal
        visible={promoModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPromoModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.promoSheet, { backgroundColor: theme.bg.canvas }]}>
            <View style={styles.promoHeroWrap}>
              <Image
                source={RIDER_ILLUSTRATIONS.promoBanner}
                style={styles.promoHeroImg}
                resizeMode="cover"
              />
              <Pressable
                onPress={() => setPromoModalOpen(false)}
                accessibilityLabel="Close promo details"
                style={styles.promoCloseBtn}
              >
                <X size={20} color="#071430" />
              </Pressable>
            </View>

            <View style={styles.promoSheetBody}>
              <Text style={[styles.promoSheetTitle, { color: theme.text.primary }]}>
                20% off your first 2 rides
              </Text>

              {[
                { label: "Applies to", value: "RYVV Go (Lagos launch)" },
                { label: "Maximum promo per ride", value: "₦3,000" },
                { label: "Uses remaining", value: "2 / 2" },
                { label: "Accepted payment methods", value: "Cash, Paystack (Card / Transfer)" }
              ].map((row) => (
                <View
                  key={row.label}
                  style={[styles.promoDetailRow, { borderBottomColor: theme.border.subtle }]}
                >
                  <Text style={[styles.promoDetailLabel, { color: theme.text.muted }]}>
                    {row.label}
                  </Text>
                  <Text style={[styles.promoDetailVal, { color: theme.text.primary }]}>
                    {row.value}
                  </Text>
                </View>
              ))}

              <View style={{ marginTop: 14 }}>
                <RyvvButton
                  label={promoApplied ? "Applied — Book a Ride" : "Apply Offer"}
                  onPress={() => {
                    setPromoApplied(true);
                    setPromoModalOpen(false);
                    openBooking();
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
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
    gap: 18,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  activeTripStrip: {
    borderRadius: RYVV_RADII.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  activeStripLabel: { color: "rgba(255,255,255,0.82)", fontSize: 11, fontWeight: "800" },
  activeStripDest: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", marginTop: 2 },
  promoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 13
  },
  promoIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center"
  },
  promoTitle: { fontSize: 14, fontWeight: "800" },
  promoSub: { fontSize: 12, marginTop: 2 },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  greeting: {
    flex: 1,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.6
  },
  cityChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  cityDot: { width: 7, height: 7, borderRadius: 4 },
  cityChipText: { fontSize: 12, fontWeight: "700" },
  serviceGrid: {
    flexDirection: "row",
    gap: 10
  },
  serviceTile: {
    flex: 1,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    position: "relative"
  },
  promoCornerDot: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 20,
    height: 20,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center"
  },
  serviceImgWrap: {
    width: 64,
    height: 48,
    marginBottom: 6,
    alignItems: "center",
    justifyContent: "center"
  },
  serviceImgSkeleton: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center"
  },
  serviceImg: { width: 64, height: 48 },
  serviceTitle: { fontSize: 14, fontWeight: "800" },
  serviceSub: { fontSize: 11, fontWeight: "500", marginTop: 2, textAlign: "center" },
  whereToBar: {
    minHeight: 58,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  whereToText: { flex: 1, fontSize: 17, fontWeight: "700" },
  laterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  laterText: { fontSize: 13, fontWeight: "700" },
  destList: { gap: 2 },
  destRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  destIconBox: {
    width: 42,
    height: 42,
    borderRadius: RYVV_RADII.input,
    alignItems: "center",
    justifyContent: "center"
  },
  destTitle: { fontSize: 15, fontWeight: "700" },
  destAddr: { fontSize: 13, marginTop: 2 },
  roadmapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 14
  },
  roadmapIcon: { width: 44, height: 44 },
  roadmapTitle: { fontSize: 14, fontWeight: "800" },
  roadmapSub: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.56)",
    justifyContent: "flex-end"
  },
  promoSheet: {
    borderTopLeftRadius: RYVV_RADII.container,
    borderTopRightRadius: RYVV_RADII.container,
    overflow: "hidden",
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  promoHeroWrap: {
    height: 210,
    position: "relative",
    backgroundColor: "#1E4DF8"
  },
  promoHeroImg: { width: "100%", height: "100%" },
  promoCloseBtn: {
    position: "absolute",
    top: 16,
    right: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center"
  },
  promoSheetBody: { padding: 22, paddingBottom: 28 },
  promoSheetTitle: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5, marginBottom: 12 },
  promoDetailRow: { paddingVertical: 11, borderBottomWidth: 1, gap: 3 },
  promoDetailLabel: { fontSize: 12, fontWeight: "500" },
  promoDetailVal: { fontSize: 15, fontWeight: "700" }
});
