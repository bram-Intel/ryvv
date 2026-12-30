import { useCallback, useRef, useState } from "react";
import Constants from "expo-constants";
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ChevronRight,
  ExternalLink,
  Globe,
  Info,
  LogOut,
  Route,
  Trash2,
  X
} from "lucide-react-native";
import {
  RyvvButton,
  RyvvCardWaveIcon,
  RyvvFadeSlide,
  RyvvPinIcon,
  RyvvPressableScale,
  RyvvPullToRefreshScrollView,
  RyvvPulseBeacon,
  RyvvShieldIcon,
  RyvvSlidingPillTrack,
  RyvvSteeringIcon,
  RyvvSupportIcon,
  RyvvThemeIcon,
  RyvvToggle,
  useRyvvAuth,
  useRyvvTheme,
  type ThemePreference
} from "@ryvv/mobile-core";

const APPEARANCE_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Daylight" },
  { id: "dark", label: "Midnight" }
];

export function UnifiedAccountView({ modalClose = false }: { modalClose?: boolean }) {
  const { theme, isDark, preference, setPreference } = useRyvvTheme();
  const { api, session, updateUser, signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();

  const [focusTick, setFocusTick] = useState(0);
  const hasFocusedOnceRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [appearanceExpanded, setAppearanceExpanded] = useState(false);
  const [shareLiveLoc, setShareLiveLoc] = useState(true);
  const [inAppCalls, setInAppCalls] = useState(true);

  const refreshProfile = useCallback(async () => {
    setRefreshing(true);
    try {
      const me = await api.getMe();
      const nextName = me.fullName ?? null;
      const nextAvatar = me.avatarUrl ?? null;
      if (
        nextName !== (session?.user.fullName ?? null) ||
        nextAvatar !== (session?.user.avatarUrl ?? null)
      ) {
        await updateUser({ fullName: nextName, avatarUrl: nextAvatar });
      }
    } catch {
      // ignore offline
    } finally {
      setRefreshing(false);
    }
  }, [api, session?.user.avatarUrl, session?.user.fullName, updateUser]);

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        setFocusTick((t) => t + 1);
      } else {
        hasFocusedOnceRef.current = true;
      }
    }, [])
  );

  const fullName = session?.user.fullName?.trim() || "RYVV Member";
  const contactLine = session?.user.phoneE164 ?? session?.user.email ?? "Verified RYVV Rider";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const activeAppearanceLabel =
    APPEARANCE_OPTIONS.find((o) => o.id === preference)?.label ?? "System";

  const handleOpenDriverApp = () => {
    void Linking.openURL("ryvv-driver://").catch(() => {
      void Linking.openURL("https://ryvv.net/early-access?role=driver").catch(() => undefined);
    });
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace("/onboarding");
  };

  const handleDelete = () => {
    const run = async () => {
      await deleteAccount();
      router.replace("/onboarding");
    };
    if (Platform.OS === "web") {
      void run();
      return;
    }
    Alert.alert(
      "Delete account?",
      "This permanently disables your RYVV account and revokes active sessions.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete account", style: "destructive", onPress: () => void run() }
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      {/* Clean Centered Header (modal close circle only when pushed standalone) */}
      <View style={styles.topBar}>
        <View style={styles.headerSpacer} />
        <Text style={[styles.headerTitle, { color: theme.text.primary }]}>
          {modalClose ? "Settings" : "Account"}
        </Text>
        {modalClose ? (
          <RyvvPressableScale
            scaleTo={0.9}
            onPress={() => router.back()}
            accessibilityLabel="Close settings"
            style={[
              styles.closeCircle,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <X size={18} color={theme.text.primary} />
          </RyvvPressableScale>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={refreshProfile}
        contentContainerStyle={styles.scroll}
      >
        {/* Capsule 1: Account Identity Pill */}
        <RyvvFadeSlide triggerKey={focusTick} delay={50} distance={16}>
          <RyvvPressableScale
            scaleTo={0.985}
            onPress={() => router.push("/profile-edit")}
            style={[
              styles.capsule,
              styles.identityCapsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View
              style={[
                styles.avatarRing,
                {
                  borderColor: theme.brand.velocitySky,
                  backgroundColor: isDark ? "rgba(24, 160, 251, 0.14)" : theme.bg.subtleTint
                }
              ]}
            >
              <View style={[styles.avatarInner, { backgroundColor: theme.brand.primary }]}>
                <Text style={styles.avatarInitials}>{initials || "R"}</Text>
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.identityName, { color: theme.text.primary }]} numberOfLines={1}>
                {fullName}
              </Text>
              <Text style={[styles.identitySub, { color: theme.text.muted }]} numberOfLines={1}>
                {contactLine}
              </Text>
            </View>
            <ChevronRight size={17} color={theme.text.muted} />
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Capsule 2: Featured RYVV Safety & Places Capsule */}
        <RyvvFadeSlide triggerKey={focusTick} delay={100} distance={18}>
          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.featuredTopRow}>
              <View style={styles.rowLeft}>
                <RyvvShieldIcon size={20} color={theme.brand.velocitySky} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>RYVV Safety</Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.text.muted }]}>Lagos Active</Text>
            </View>

            <View style={styles.featuredCtaWrap}>
              <RyvvButton
                label="Open Safety Center"
                onPress={() => router.push("/safety")}
              />
            </View>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable onPress={() => router.push("/saved-places")} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <RyvvPinIcon size={19} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Saved places</Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>
          </View>
        </RyvvFadeSlide>

        {/* Capsule 3: Ride & Payment Preferences */}
        <RyvvFadeSlide triggerKey={focusTick} delay={150} distance={18}>
          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Pressable onPress={() => router.push("/book")} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <RyvvCardWaveIcon size={19} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Payment methods</Text>
              </View>
              <View style={styles.rowRight}>
                <Text style={[styles.rowValue, { color: theme.text.muted }]}>Cash · Paystack</Text>
                <ChevronRight size={17} color={theme.text.muted} />
              </View>
            </Pressable>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <View style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <Route size={19} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Distance units</Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.text.muted }]}>Kilometres (km)</Text>
            </View>
          </View>
        </RyvvFadeSlide>

        {/* Capsule 4: Standalone Appearance Capsule (expands smoothly to spring-gliding picker) */}
        <RyvvFadeSlide triggerKey={focusTick} delay={195} distance={18}>
          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Pressable
              onPress={() => setAppearanceExpanded((prev) => !prev)}
              style={styles.capsuleRow}
            >
              <View style={styles.rowLeft}>
                <RyvvThemeIcon size={19} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Appearance</Text>
              </View>
              <View style={styles.rowRight}>
                <Text style={[styles.rowValue, { color: theme.text.brandAccent }]}>
                  {activeAppearanceLabel}
                </Text>
                <ChevronRight size={17} color={theme.text.muted} />
              </View>
            </Pressable>

            {appearanceExpanded ? (
              <View style={styles.appearanceTray}>
                <RyvvSlidingPillTrack
                  count={APPEARANCE_OPTIONS.length}
                  activeIndex={Math.max(
                    0,
                    APPEARANCE_OPTIONS.findIndex((o) => o.id === preference)
                  )}
                  pillBackground={theme.bg.subtleTint}
                  pillBorderColor={theme.border.brand}
                  padding={4}
                  borderRadius={12}
                  style={[
                    styles.segmentedTrack,
                    { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                  ]}
                >
                  {APPEARANCE_OPTIONS.map((opt) => {
                    const active = preference === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => setPreference(opt.id)}
                        style={styles.segmentBtn}
                      >
                        <Text
                          style={[
                            styles.segmentLabel,
                            { color: active ? theme.text.brandAccent : theme.text.secondary }
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </RyvvSlidingPillTrack>
              </View>
            ) : null}
          </View>
        </RyvvFadeSlide>

        {/* Capsule 5: Drive & Earn Reroute + Live Operating Market */}
        <RyvvFadeSlide triggerKey={focusTick} delay={240} distance={18}>
          <RyvvPressableScale
            scaleTo={0.985}
            onPress={handleOpenDriverApp}
            style={[
              styles.capsule,
              styles.driverCapsule,
              {
                backgroundColor: isDark ? "rgba(11, 79, 217, 0.14)" : theme.bg.subtleTint,
                borderColor: theme.border.brand
              }
            ]}
          >
            <View style={styles.rowLeft}>
              <RyvvSteeringIcon size={21} color={theme.brand.velocitySky} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Drive &amp; earn with RYVV
                </Text>
                <Text style={[styles.marketMeta, { color: theme.text.secondary }]}>
                  Switch to RYVV Driver for flexible Lagos earnings
                </Text>
              </View>
            </View>
            <ChevronRight size={17} color={theme.text.brandAccent} />
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Capsule 6: Live Operating Market */}
        <RyvvFadeSlide triggerKey={focusTick} delay={275} distance={18}>
          <View
            style={[
              styles.capsule,
              styles.marketCapsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.rowLeft}>
              <RyvvPulseBeacon color={theme.brand.velocitySky} size={7} ringScale={2.5} />
              <View>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Lagos Metropolitan
                </Text>
                <Text style={[styles.marketMeta, { color: theme.text.muted }]}>
                  Connected · Live Dispatch · NGN
                </Text>
              </View>
            </View>
            <Globe size={18} color={theme.text.muted} />
          </View>
        </RyvvFadeSlide>

        {/* Quiet Sentence-Case Section: Data & privacy */}
        <RyvvFadeSlide triggerKey={focusTick} delay={310} distance={18} style={styles.sectionGroup}>
          <Text style={[styles.sectionLabel, { color: theme.text.muted }]}>Data &amp; privacy</Text>

          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.toggleCardBlock}>
              <View style={styles.toggleHeader}>
                <Text style={[styles.toggleTitle, { color: theme.text.primary }]}>
                  Live trip location
                </Text>
                <RyvvToggle
                  value={shareLiveLoc}
                  onValueChange={setShareLiveLoc}
                  accessibilityLabel="Toggle live trip location sharing"
                />
              </View>
              <Text style={[styles.toggleDesc, { color: theme.text.muted }]}>
                Allow RYVV to share real-time pickup coordinates with your assigned driver while a
                ride is active.
              </Text>
            </View>

            <View style={[styles.fullDivider, { backgroundColor: theme.border.subtle }]} />

            <View style={styles.toggleCardBlock}>
              <View style={styles.toggleHeader}>
                <Text style={[styles.toggleTitle, { color: theme.text.primary }]}>
                  In-app voice &amp; masked calls
                </Text>
                <RyvvToggle
                  value={inAppCalls}
                  onValueChange={setInAppCalls}
                  accessibilityLabel="Toggle masked in-app calls"
                />
              </View>
              <Text style={[styles.toggleDesc, { color: theme.text.muted }]}>
                Keep your personal phone number private when coordinating pickup with drivers.
              </Text>
            </View>

            <View style={[styles.fullDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable
              onPress={() => void Linking.openURL("https://ryvv.net/terms").catch(() => undefined)}
              style={styles.capsuleRow}
            >
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Terms of Service</Text>
              <ExternalLink size={16} color={theme.text.muted} />
            </Pressable>

            <View style={[styles.fullDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable
              onPress={() => void Linking.openURL("https://ryvv.net/privacy").catch(() => undefined)}
              style={styles.capsuleRow}
            >
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Privacy Policy</Text>
              <ExternalLink size={16} color={theme.text.muted} />
            </Pressable>
          </View>
        </RyvvFadeSlide>

        {/* Quiet Sentence-Case Section: App & account */}
        <RyvvFadeSlide triggerKey={focusTick} delay={350} distance={18} style={styles.sectionGroup}>
          <Text style={[styles.sectionLabel, { color: theme.text.muted }]}>App &amp; account</Text>

          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <Info size={18} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Version</Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.text.muted }]}>
                {Constants.expoConfig?.version ?? "1.0.0"}
              </Text>
            </View>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable onPress={() => router.push("/support")} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <RyvvSupportIcon size={18} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Send feedback &amp; help
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable onPress={() => void handleSignOut()} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <LogOut size={18} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Sign out</Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable onPress={handleDelete} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <Trash2 size={18} color={theme.semantic.dangerText} />
                <Text style={[styles.rowTitle, { color: theme.semantic.dangerText }]}>
                  Delete account
                </Text>
              </View>
              <ChevronRight size={17} color={theme.semantic.dangerText} />
            </Pressable>
          </View>
        </RyvvFadeSlide>
      </RyvvPullToRefreshScrollView>
    </SafeAreaView>
  );
}

export default function RiderAccountHubScreen() {
  return <UnifiedAccountView modalClose={false} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  headerSpacer: { width: 40 },
  headerTitle: {
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3
  },
  closeCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 38,
    gap: 14,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  capsule: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden"
  },
  identityCapsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  avatarRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarInner: {
    width: "100%",
    height: "100%",
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarInitials: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800"
  },
  identityName: {
    fontSize: 16.5,
    fontWeight: "800",
    letterSpacing: -0.2
  },
  identitySub: {
    fontSize: 13,
    marginTop: 2
  },
  featuredTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14
  },
  featuredCtaWrap: {
    paddingHorizontal: 16,
    paddingBottom: 16
  },
  capsuleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    minHeight: 56,
    paddingVertical: 14,
    gap: 12
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    flexShrink: 1
  },
  rowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: "600"
  },
  rowValue: {
    fontSize: 14,
    fontWeight: "500"
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 50,
    marginRight: 18
  },
  fullDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 18
  },
  appearanceTray: {
    paddingHorizontal: 16,
    paddingBottom: 14
  },
  segmentedTrack: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    borderWidth: 1
  },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  segmentLabel: { fontSize: 13, fontWeight: "700" },
  driverCapsule: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 15,
    gap: 12
  },
  marketCapsule: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 15
  },
  marketMeta: {
    fontSize: 12.5,
    marginTop: 2
  },
  sectionGroup: {
    gap: 10,
    marginTop: 6
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 6
  },
  toggleCardBlock: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 8
  },
  toggleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  toggleTitle: {
    fontSize: 15.5,
    fontWeight: "600",
    flex: 1
  },
  toggleDesc: {
    fontSize: 13.5,
    lineHeight: 19.5
  }
});
