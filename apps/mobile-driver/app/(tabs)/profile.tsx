import { useCallback, useRef, useState } from "react";
import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Camera,
  ChevronRight,
  ExternalLink,
  Globe,
  Info,
  LogOut,
  Trash2
} from "lucide-react-native";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import {
  RyvvButton,
  RyvvCashIcon,
  RyvvFadeSlide,
  RyvvKycDocIcon,
  RyvvNavArrowIcon,
  RyvvPressableScale,
  RyvvPullToRefreshScrollView,
  RyvvPulseBeacon,
  RyvvShieldIcon,
  RyvvSlidingPillTrack,
  RyvvThemeIcon,
  RyvvToggle,
  useRyvvAuth,
  useRyvvTheme,
  type ThemePreference
} from "@ryvv/mobile-core";
import { stopDriverBackgroundTracking } from "../../src/tasks/background-location";

const APPEARANCE_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Daylight" },
  { id: "dark", label: "Midnight" }
];

/**
 * Streams a local camera/gallery URI directly as a native binary Blob to Cloudflare R2.
 * Zero Base64 bridge serialization & zero O(N*64) JS-thread decoding freeze.
 */
async function uploadUriDirectToR2(uploadUrl: string, fileUri: string, contentType: string): Promise<void> {
  const localRes = await fetch(fileUri);
  if (!localRes.ok) {
    throw new Error("Could not read selected image from device.");
  }
  const blob = await localRes.blob();
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob
  });
  if (!putRes.ok) {
    throw new Error(`Photo upload failed (HTTP ${putRes.status}).`);
  }
}

export default function DriverProfileScreen() {
  const { theme, isDark, preference, setPreference } = useRyvvTheme();
  const { api, session, updateUser, signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();

  const [focusTick, setFocusTick] = useState(0);
  const hasFocusedOnceRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [appearanceExpanded, setAppearanceExpanded] = useState(false);
  const [requestHaptics, setRequestHaptics] = useState(true);
  const [adaptiveGps, setAdaptiveGps] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastMeSyncRef = useRef(0);

  const syncProfile = useCallback(
    async (manual = false) => {
      if (!manual && Date.now() - lastMeSyncRef.current < 60_000 && session?.user.avatarUrl) {
        return;
      }
      if (manual) setRefreshing(true);
      lastMeSyncRef.current = Date.now();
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
        if (manual) setRefreshing(false);
      }
    },
    [api, session?.user.avatarUrl, session?.user.fullName, updateUser]
  );

  useFocusEffect(
    useCallback(() => {
      if (hasFocusedOnceRef.current) {
        setFocusTick((t) => t + 1);
      } else {
        hasFocusedOnceRef.current = true;
      }
      void syncProfile(false);
    }, [syncProfile])
  );

  const handleUploadAvatar = async () => {
    if (uploadingPhoto) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Photo permission needed", "Allow gallery access to set your driver photo.");
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.55
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const contentType = asset.mimeType ?? "image/jpeg";
      setUploadingPhoto(true);

      const presign = await api.presignAvatarUpload(contentType);
      if (!presign.uploadUrl.includes("r2-dev.ryvv.local")) {
        await uploadUriDirectToR2(presign.uploadUrl, asset.uri, contentType);
      }

      const updated = await api.updateProfile({ avatarStorageKey: presign.storageKey });
      await updateUser({ avatarUrl: updated.avatarUrl ?? null });
    } catch (err) {
      Alert.alert("Could not update photo", (err as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const fullName = session?.user.fullName?.trim() || "RYVV Partner Driver";
  const contactLine = session?.user.phoneE164 ?? session?.user.email ?? "Verified Partner";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const activeAppearanceLabel =
    APPEARANCE_OPTIONS.find((o) => o.id === preference)?.label ?? "Midnight";

  const handleOpenRiderApp = () => {
    void Linking.openURL("ryvv://").catch(() => {
      void Linking.openURL("https://ryvv.net").catch(() => undefined);
    });
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await stopDriverBackgroundTracking().catch(() => undefined);
      await signOut();
      router.replace("/auth");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = () => {
    const runDelete = async () => {
      setBusy(true);
      try {
        await stopDriverBackgroundTracking();
        await deleteAccount();
        router.replace("/auth");
      } finally {
        setBusy(false);
      }
    };

    if (Platform.OS === "web") {
      void runDelete();
      return;
    }

    Alert.alert(
      "Delete Your Driver Account?",
      "This permanently disables your RYVV Driver account and stops background tracking. Regulatory compliance records are retained per state law.",
      [
        { text: "Keep Account", style: "cancel" },
        { text: "Delete Account", style: "destructive", onPress: () => void runDelete() }
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <View style={styles.topBar}>
        <Text style={[styles.headerTitle, { color: theme.text.primary }]}>Account</Text>
      </View>

      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={() => syncProfile(true)}
        contentContainerStyle={styles.scroll}
      >
        {/* Capsule 1: Partner Identity Pill (Tap Avatar to Upload Driver Portrait!) */}
        <RyvvFadeSlide triggerKey={focusTick} delay={50} distance={16}>
          <Pressable
            onPress={() => void handleUploadAvatar()}
            disabled={uploadingPhoto}
            style={[
              styles.capsule,
              styles.identityCapsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={{ position: "relative" }}>
              <View
                style={[
                  styles.avatarRing,
                  {
                    borderColor: theme.brand.velocitySky,
                    backgroundColor: isDark ? "rgba(24, 160, 251, 0.14)" : theme.bg.subtleTint
                  }
                ]}
              >
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color={theme.brand.velocitySky} />
                ) : session?.user.avatarUrl ? (
                  <Image
                    source={{ uri: session.user.avatarUrl }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <View style={[styles.avatarInner, { backgroundColor: theme.brand.primary }]}>
                    <Text style={styles.avatarInitials}>{initials || "D"}</Text>
                  </View>
                )}
              </View>
              <View
                style={[
                  styles.cameraBadge,
                  { backgroundColor: theme.brand.primary, borderColor: theme.bg.surface }
                ]}
              >
                <Camera size={11} color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.identityName, { color: theme.text.primary }]} numberOfLines={1}>
                {fullName}
              </Text>
              <Text style={[styles.identitySub, { color: theme.text.muted }]} numberOfLines={1}>
                {contactLine}
              </Text>
              <Text style={[styles.avatarHint, { color: theme.text.brandAccent }]}>
                {uploadingPhoto
                  ? "Uploading portrait..."
                  : session?.user.avatarUrl
                    ? "Tap to update profile photo"
                    : "Tap to add your driver photo"}
              </Text>
            </View>
          </Pressable>
        </RyvvFadeSlide>

        {/* Capsule 2: Featured Partner Compliance & Earnings Capsule */}
        <RyvvFadeSlide triggerKey={focusTick} delay={100} distance={18}>
          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.featuredTopRow}>
              <View style={styles.rowLeft}>
                <RyvvKycDocIcon size={20} color={theme.brand.velocitySky} filled />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Partner Compliance
                </Text>
              </View>
              <Text style={[styles.rowValue, { color: theme.text.muted }]}>Lagos 7-Doc</Text>
            </View>

            <View style={styles.featuredCtaWrap}>
              <RyvvButton
                label="Manage KYC & Vehicle"
                onPress={() => router.push("/(tabs)/kyc")}
              />
            </View>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable onPress={() => router.push("/(tabs)/earnings")} style={styles.capsuleRow}>
              <View style={styles.rowLeft}>
                <RyvvCashIcon size={19} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Earnings &amp; Commission
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>
          </View>
        </RyvvFadeSlide>

        {/* Capsule 3: Standalone Appearance Capsule (Midnight recommended for night driving) */}
        <RyvvFadeSlide triggerKey={focusTick} delay={150} distance={18}>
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
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Cockpit appearance
                </Text>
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

        {/* Capsule 4: Switch to Rider App */}
        <RyvvFadeSlide triggerKey={focusTick} delay={195} distance={18}>
          <RyvvPressableScale
            scaleTo={0.985}
            onPress={handleOpenRiderApp}
            style={[
              styles.capsule,
              styles.switchCapsule,
              {
                backgroundColor: isDark ? "rgba(11, 79, 217, 0.14)" : theme.bg.subtleTint,
                borderColor: theme.border.brand
              }
            ]}
          >
            <View style={styles.rowLeft}>
              <RyvvNavArrowIcon size={20} color={theme.brand.velocitySky} filled />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Book a ride on RYVV
                </Text>
                <Text style={[styles.marketMeta, { color: theme.text.secondary }]}>
                  Open the dedicated RYVV Passenger app
                </Text>
              </View>
            </View>
            <ChevronRight size={17} color={theme.text.brandAccent} />
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Capsule 5: Live Operating Market */}
        <RyvvFadeSlide triggerKey={focusTick} delay={230} distance={18}>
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
                  Partner Dispatch Active · NGN
                </Text>
              </View>
            </View>
            <Globe size={18} color={theme.text.muted} />
          </View>
        </RyvvFadeSlide>

        {/* Quiet Section: Driving preferences */}
        <RyvvFadeSlide triggerKey={focusTick} delay={270} distance={18} style={styles.sectionGroup}>
          <Text style={[styles.sectionLabel, { color: theme.text.muted }]}>
            Driving preferences
          </Text>

          <View
            style={[
              styles.capsule,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.toggleCardBlock}>
              <View style={styles.toggleHeader}>
                <Text style={[styles.toggleTitle, { color: theme.text.primary }]}>
                  Incoming request haptics
                </Text>
                <RyvvToggle
                  value={requestHaptics}
                  onValueChange={setRequestHaptics}
                  accessibilityLabel="Toggle incoming ride haptic alerts"
                />
              </View>
              <Text style={[styles.toggleDesc, { color: theme.text.muted }]}>
                Play a tactile burst alert whenever a new Lagos trip request arrives.
              </Text>
            </View>

            <View style={[styles.fullDivider, { backgroundColor: theme.border.subtle }]} />

            <View style={styles.toggleCardBlock}>
              <View style={styles.toggleHeader}>
                <Text style={[styles.toggleTitle, { color: theme.text.primary }]}>
                  Adaptive GPS battery saver
                </Text>
                <RyvvToggle
                  value={adaptiveGps}
                  onValueChange={setAdaptiveGps}
                  accessibilityLabel="Toggle adaptive GPS battery saver"
                />
              </View>
              <Text style={[styles.toggleDesc, { color: theme.text.muted }]}>
                Automatically uses 10s balanced pings while waiting and switches to high-accuracy
                4s GPS during active trips.
              </Text>
            </View>

            <View style={[styles.fullDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable
              onPress={() => void Linking.openURL("tel:112").catch(() => undefined)}
              style={styles.capsuleRow}
            >
              <View style={styles.rowLeft}>
                <RyvvShieldIcon size={18} color={theme.semantic.dangerText} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Nigeria Emergency 112
                </Text>
              </View>
              <ExternalLink size={16} color={theme.text.muted} />
            </Pressable>
          </View>
        </RyvvFadeSlide>

        {/* Quiet Section: App & account */}
        <RyvvFadeSlide triggerKey={focusTick} delay={310} distance={18} style={styles.sectionGroup}>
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

            <Pressable
              disabled={busy}
              onPress={() => void handleSignOut()}
              style={styles.capsuleRow}
            >
              <View style={styles.rowLeft}>
                <LogOut size={18} color={theme.text.secondary} />
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Sign out</Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <View style={[styles.insetDivider, { backgroundColor: theme.border.subtle }]} />

            <Pressable
              disabled={busy}
              onPress={handleDeleteAccount}
              style={styles.capsuleRow}
            >
              <View style={styles.rowLeft}>
                <Trash2 size={18} color={theme.semantic.dangerText} />
                <Text style={[styles.rowTitle, { color: theme.semantic.dangerText }]}>
                  Delete driver account
                </Text>
              </View>
              <ChevronRight size={17} color={theme.semantic.dangerText} />
            </Pressable>
          </View>
        </RyvvFadeSlide>

        <Text style={[styles.versionNote, { color: theme.text.muted }]}>
          {RYVV_BRAND.name} Driver · {RYVV_BRAND.tagline}
        </Text>
      </RyvvPullToRefreshScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: -0.3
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
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 24
  },
  avatarInner: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center"
  },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarHint: { fontSize: 11.5, fontWeight: "700", marginTop: 3 },
  avatarInitials: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  identityName: { fontSize: 16.5, fontWeight: "800", letterSpacing: -0.2 },
  identitySub: { fontSize: 13, marginTop: 2 },
  featuredTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14
  },
  featuredCtaWrap: { paddingHorizontal: 16, paddingBottom: 16 },
  capsuleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    minHeight: 56,
    paddingVertical: 14,
    gap: 12
  },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 14, flexShrink: 1 },
  rowRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowTitle: { fontSize: 15.5, fontWeight: "600" },
  rowValue: { fontSize: 14, fontWeight: "500" },
  insetDivider: { height: StyleSheet.hairlineWidth, marginLeft: 50, marginRight: 18 },
  fullDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 18 },
  appearanceTray: { paddingHorizontal: 16, paddingBottom: 14 },
  segmentedTrack: { flexDirection: "row", padding: 4, borderRadius: 14, borderWidth: 1 },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  segmentLabel: { fontSize: 13, fontWeight: "700" },
  switchCapsule: {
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
  marketMeta: { fontSize: 12.5, marginTop: 2 },
  sectionGroup: { gap: 10, marginTop: 6 },
  sectionLabel: { fontSize: 14, fontWeight: "600", paddingHorizontal: 6 },
  toggleCardBlock: { paddingHorizontal: 18, paddingVertical: 16, gap: 8 },
  toggleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  toggleTitle: { fontSize: 15.5, fontWeight: "600", flex: 1 },
  toggleDesc: { fontSize: 13.5, lineHeight: 19.5 },
  versionNote: { textAlign: "center", fontSize: 11.5, marginTop: 6 }
});
