import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { CheckCircle2, FileUp } from "lucide-react-native";
import {
  RyvvApiError,
  RyvvBadge,
  RyvvButton,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvKycDocIcon,
  RyvvPressableScale,
  RyvvPullToRefreshScrollView,
  RyvvPulseBeacon,
  RyvvSkeleton,
  RyvvSlidingPillTrack,
  RyvvSteeringIcon,
  useRyvvAuth,
  useRyvvTheme,
  type DriverMeResponse
} from "@ryvv/mobile-core";

const VEHICLE_TIERS = [
  { code: "ECONOMY" as const, label: "RYVV Go" },
  { code: "COMFORT" as const, label: "Comfort" },
  { code: "EXECUTIVE" as const, label: "Executive" }
];

export default function DriverKycScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { api } = useRyvvAuth();

  const [profile, setProfile] = useState<DriverMeResponse | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [focusTick, setFocusTick] = useState(0);

  // Lagos-first onboarding vehicle form
  const zoneSlug = "lagos" as const;
  const [categoryCode, setCategoryCode] = useState<"ECONOMY" | "COMFORT" | "EXECUTIVE">("ECONOMY");
  const [make, setMake] = useState("Toyota");
  const [model, setModel] = useState("Corolla");
  const [year, setYear] = useState("2018");
  const [color, setColor] = useState("Silver");
  const [plateNumber, setPlateNumber] = useState("LSR-428-KY");
  const [engineCc, setEngineCc] = useState("1800");

  const [busyDoc, setBusyDoc] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadProfile = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const me = await api.getDriverProfile();
        setProfile(me);
        setNeedsOnboarding(false);
      } catch (err) {
        if (err instanceof RyvvApiError && err.code === "DRIVER_PROFILE_NOT_FOUND") {
          setNeedsOnboarding(true);
        } else {
          setNotice({ kind: "err", text: (err as Error).message });
        }
      } finally {
        setLoadingInitial(false);
        setRefreshing(false);
      }
    },
    [api]
  );

  useEffect(() => {
    void loadProfile(false);
  }, [loadProfile]);

  useFocusEffect(
    useCallback(() => {
      setFocusTick((t) => t + 1);
      void loadProfile(false);
    }, [loadProfile])
  );

  const handleOnboard = async () => {
    setSubmitting(true);
    setNotice(null);
    try {
      await api.onboardDriver({
        zoneSlug,
        vehicleCategoryCode: categoryCode,
        vehicle: {
          make: make.trim(),
          model: model.trim(),
          year: Number(year) || 2018,
          color: color.trim(),
          plateNumber: plateNumber.trim().toUpperCase(),
          engineCc: Number(engineCc) || 1800
        }
      });
      setNotice({
        kind: "ok",
        text: "Vehicle registered! Upload your 7 Lagos KYC documents below."
      });
      await loadProfile(false);
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const decodeBase64ToBytes = (b64: string): Uint8Array => {
    const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const lookup = new Uint8Array(256);
    for (let i = 0; i < alphabet.length; i++) lookup[alphabet.charCodeAt(i)] = i;
    const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
    const out = new Uint8Array((clean.length * 3) / 4 - padding);
    let ptr = 0;
    for (let i = 0; i < clean.length; i += 4) {
      const a = lookup[clean.charCodeAt(i)] ?? 0;
      const b = lookup[clean.charCodeAt(i + 1)] ?? 0;
      const c = lookup[clean.charCodeAt(i + 2)] ?? 0;
      const d = lookup[clean.charCodeAt(i + 3)] ?? 0;
      const triplet = (a << 18) | (b << 12) | (c << 6) | d;
      if (ptr < out.length) out[ptr++] = (triplet >> 16) & 0xff;
      if (ptr < out.length) out[ptr++] = (triplet >> 8) & 0xff;
      if (ptr < out.length) out[ptr++] = triplet & 0xff;
    }
    return out;
  };

  const uploadBinaryToR2 = (uploadUrl: string, contentType: string, bytes: Uint8Array) =>
    new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl, true);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Storage upload rejected (HTTP ${xhr.status}).`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error while uploading document image."));
      xhr.send(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    });

  const handleUploadDoc = async (docType: string) => {
    setBusyDoc(docType);
    setNotice(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.72,
        base64: true
      });

      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) return;
      const contentType = asset.mimeType ?? "image/jpeg";

      let bytes: Uint8Array;
      if (asset.base64 && asset.base64.length > 0) {
        bytes = decodeBase64ToBytes(asset.base64);
      } else {
        const fileRes = await fetch(asset.uri);
        if (!fileRes.ok) {
          throw new Error("Could not read selected image file from device.");
        }
        bytes = new Uint8Array(await fileRes.arrayBuffer());
      }

      if (bytes.byteLength < 100) {
        throw new Error("Selected image appears empty. Please pick a valid photo.");
      }

      // 1. Obtain native SigV4 Cloudflare R2 presigned upload URL
      const presigned = await api.presignDocumentUpload(docType, contentType, bytes.byteLength);

      // 2. Upload raw JPEG/PNG binary bytes directly to private Cloudflare R2 bucket
      if (!presigned.uploadUrl.includes("localhost-r2-placeholder")) {
        await uploadBinaryToR2(presigned.uploadUrl, contentType, bytes);
      }

      // 3. Register document metadata & trigger auto-advance to UNDER_REVIEW
      const oneYearAhead = new Date(Date.now() + 365 * 86_400_000).toISOString();
      const submitted = await api.submitDriverDocument({
        docType,
        storageKey: presigned.storageKey,
        expiresAtIso: oneYearAhead
      });

      setNotice({
        kind: "ok",
        text: `${docType.replace(/_/g, " ")} uploaded · Status: ${submitted.driverStatus}.`
      });
      await loadProfile(false);
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusyDoc(null);
    }
  };

  const DOC_LABELS: Record<string, string> = {
    NIN: "National ID (NIN)",
    DRIVERS_LICENSE: "Driver's License",
    LASDRI: "LASDRI Card",
    LASRRA: "LASRRA Card",
    HACKNEY_PERMIT: "Hackney Permit",
    ROADWORTHINESS: "Roadworthiness Certificate",
    COMPREHENSIVE_INSURANCE: "Vehicle Insurance",
    VEHICLE_INSURANCE: "Vehicle Insurance",
    VEHICLE_REGISTRATION: "Vehicle Registration"
  };

  const STATUS_LABELS: Record<string, string> = {
    APPROVED: "Verified",
    UNDER_REVIEW: "Under review",
    PENDING_KYC: "Action needed",
    PENDING: "Submitted",
    MISSING: "Required",
    REJECTED: "Re-upload needed",
    EXPIRED: "Expired",
    SUSPENDED: "Suspended"
  };

  const formatDocLabel = (docType: string) =>
    DOC_LABELS[docType] ??
    docType
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const formatStatusLabel = (status: string) =>
    STATUS_LABELS[status] ??
    status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const completedCount =
    profile?.kycChecklist.filter((d) => d.status === "APPROVED" || d.status === "PENDING").length ??
    0;
  const totalDocs = profile?.kycChecklist.length ?? 7;
  const progressPct = Math.round((completedCount / Math.max(1, totalDocs)) * 100);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <RyvvPullToRefreshScrollView
        refreshing={refreshing}
        onRefresh={() => void loadProfile(true)}
        contentContainerStyle={styles.scroll}
      >
        <RyvvFadeSlide triggerKey={focusTick} delay={40} distance={14}>
          <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
            DRIVER VERIFICATION
          </Text>
          <Text style={[styles.title, { color: theme.text.primary }]}>Vehicle &amp; Docs</Text>
          <Text style={[styles.sub, { color: theme.text.muted }]}>
            Add your car details and upload your Lagos compliance documents to start driving.
          </Text>
        </RyvvFadeSlide>

        {notice ? (
          <View
            style={[
              styles.notice,
              {
                backgroundColor:
                  notice.kind === "err" ? theme.semantic.dangerBg : theme.semantic.successBg,
                borderColor:
                  notice.kind === "err"
                    ? theme.semantic.dangerBorder
                    : theme.semantic.successBorder
              }
            ]}
          >
            <Text
              style={[
                styles.noticeText,
                {
                  color:
                    notice.kind === "err"
                      ? theme.semantic.dangerText
                      : theme.semantic.successText
                }
              ]}
            >
              {notice.text}
            </Text>
          </View>
        ) : null}

        {loadingInitial ? (
          <View style={{ gap: 12 }}>
            <View
              style={[
                styles.capsule,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, padding: 18, gap: 10 }
              ]}
            >
              <RyvvSkeleton width={140} height={13} borderRadius={6} />
              <RyvvSkeleton width="75%" height={22} borderRadius={8} />
              <RyvvSkeleton width="100%" height={8} borderRadius={4} />
            </View>
            {[0, 1, 2].map((i) => (
              <View
                key={`kyc-sk-${i}`}
                style={[
                  styles.capsule,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, padding: 16 }
                ]}
              >
                <RyvvSkeleton width="65%" height={16} borderRadius={6} />
              </View>
            ))}
          </View>
        ) : needsOnboarding ? (
          <RyvvFadeSlide triggerKey={focusTick} delay={100} distance={18}>
            <View
              style={[
                styles.capsule,
                styles.formCard,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              {/* Active Launch City Pill (Lagos-first per client directive) */}
              <View
                style={[
                  styles.cityRow,
                  {
                    backgroundColor: isDark ? "rgba(24, 160, 251, 0.12)" : theme.bg.subtleTint,
                    borderColor: theme.border.brand
                  }
                ]}
              >
                <RyvvPulseBeacon color={theme.brand.velocitySky} size={7} ringScale={2.4} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cityTitle, { color: theme.text.primary }]}>
                    Lagos Metropolitan Launch
                  </Text>
                  <Text style={[styles.citySub, { color: theme.text.muted }]}>
                    Abuja FCT onboarding opens during Phase 2 expansion
                  </Text>
                </View>
              </View>

              <Text style={[styles.sectionLabel, { color: theme.text.secondary }]}>
                Vehicle category
              </Text>
              <RyvvSlidingPillTrack
                count={VEHICLE_TIERS.length}
                activeIndex={Math.max(
                  0,
                  VEHICLE_TIERS.findIndex((t) => t.code === categoryCode)
                )}
                pillBackground={theme.bg.subtleTint}
                pillBorderColor={theme.border.brand}
                padding={4}
                borderRadius={12}
                style={[
                  styles.tierTrack,
                  { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                ]}
              >
                {VEHICLE_TIERS.map((tier) => {
                  const active = categoryCode === tier.code;
                  return (
                    <Pressable
                      key={tier.code}
                      onPress={() => setCategoryCode(tier.code)}
                      style={styles.tierBtn}
                    >
                      <Text
                        style={[
                          styles.tierText,
                          { color: active ? theme.text.brandAccent : theme.text.secondary }
                        ]}
                      >
                        {tier.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </RyvvSlidingPillTrack>

              <Text style={[styles.sectionLabel, { color: theme.text.secondary }]}>
                Vehicle details
              </Text>

              <View style={styles.twoCol}>
                <TextInput
                  value={make}
                  onChangeText={setMake}
                  placeholder="Make (e.g. Toyota)"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
                <TextInput
                  value={model}
                  onChangeText={setModel}
                  placeholder="Model (e.g. Corolla)"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
              </View>

              <View style={styles.twoCol}>
                <TextInput
                  value={year}
                  onChangeText={setYear}
                  keyboardType="number-pad"
                  placeholder="Year"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
                <TextInput
                  value={color}
                  onChangeText={setColor}
                  placeholder="Color"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
              </View>

              <View style={styles.twoCol}>
                <TextInput
                  value={plateNumber}
                  onChangeText={setPlateNumber}
                  autoCapitalize="characters"
                  placeholder="Plate Number"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
                <TextInput
                  value={engineCc}
                  onChangeText={setEngineCc}
                  keyboardType="number-pad"
                  placeholder="Engine size (e.g. 1800)"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
              </View>

              <RyvvButton
                label="Register Vehicle & Continue"
                loading={submitting}
                onPress={() => void handleOnboard()}
              />
            </View>
          </RyvvFadeSlide>
        ) : profile ? (
          <>
            {/* Registered Vehicle & Progress Capsule */}
            <RyvvFadeSlide triggerKey={focusTick} delay={90} distance={18}>
              <View
                style={[
                  styles.capsule,
                  styles.vehicleCard,
                  {
                    backgroundColor: isDark ? "rgba(11, 79, 217, 0.14)" : theme.bg.subtleTint,
                    borderColor: theme.border.brand
                  }
                ]}
              >
                <View style={styles.vehTop}>
                  <RyvvIconBadge tone="brand" size={44}>
                    <RyvvSteeringIcon size={21} color={theme.brand.velocitySky} />
                  </RyvvIconBadge>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.microLabel, { color: theme.text.brandAccent }]}>
                      {profile.zone?.name ?? "LAGOS VEHICLE"}
                    </Text>
                    <Text style={[styles.vehName, { color: theme.text.primary }]}>
                      {profile.vehicles[0]
                        ? `${profile.vehicles[0].year} ${profile.vehicles[0].make} ${profile.vehicles[0].model}`
                        : "Primary Vehicle"}
                    </Text>
                    <Text style={[styles.vehMeta, { color: theme.text.muted }]}>
                      {profile.vehicles[0]?.plateNumber ?? "—"} · {profile.vehicles[0]?.color ?? "—"}
                    </Text>
                  </View>
                  <RyvvBadge
                    label={formatStatusLabel(profile.driver.status)}
                    tone={profile.driver.status === "APPROVED" ? "success" : "info"}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <View style={styles.progressHead}>
                    <Text style={[styles.progressLabel, { color: theme.text.secondary }]}>
                      Document checklist
                    </Text>
                    <Text style={[styles.progressVal, { color: theme.text.brandAccent }]}>
                      {completedCount} / {totalDocs} submitted ({progressPct}%)
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: theme.bg.canvas }]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${progressPct}%`, backgroundColor: theme.brand.velocitySky }
                      ]}
                    />
                  </View>
                </View>
              </View>
            </RyvvFadeSlide>

            {/* Dynamic State KYC Document Checklist */}
            <RyvvFadeSlide triggerKey={focusTick} delay={160} distance={18} style={{ gap: 10 }}>
              <View style={styles.checklistHead}>
                <RyvvKycDocIcon size={18} color={theme.brand.velocitySky} filled />
                <Text style={[styles.sectionHeading, { color: theme.text.primary }]}>
                  Required Documents ({profile.kycChecklist.length})
                </Text>
              </View>

              <View
                style={[
                  styles.capsule,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                {profile.kycChecklist.map((item, idx) => {
                  const isApproved = item.status === "APPROVED";
                  const tone =
                    item.status === "APPROVED"
                      ? "success"
                      : item.status === "PENDING"
                        ? "info"
                        : item.status === "EXPIRED" || item.status === "REJECTED"
                          ? "danger"
                          : "warning";

                  return (
                    <View
                      key={item.docType}
                      style={[
                        styles.docRow,
                        idx < profile.kycChecklist.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: theme.border.subtle
                        }
                      ]}
                    >
                      <View style={{ flex: 1, gap: 5 }}>
                        <Text style={[styles.docName, { color: theme.text.primary }]}>
                          {formatDocLabel(item.docType)}
                        </Text>
                        <RyvvBadge label={formatStatusLabel(item.status)} tone={tone} />
                      </View>

                      {isApproved ? (
                        <CheckCircle2 size={22} color={theme.semantic.successText} />
                      ) : (
                        <RyvvPressableScale
                          scaleTo={0.94}
                          disabled={busyDoc !== null}
                          onPress={() => void handleUploadDoc(item.docType)}
                          style={[
                            styles.uploadPill,
                            {
                              backgroundColor: theme.bg.subtleTint,
                              borderColor: theme.border.brand,
                              opacity: busyDoc === item.docType ? 0.6 : 1
                            }
                          ]}
                        >
                          <FileUp size={14} color={theme.text.brandAccent} />
                          <Text style={[styles.uploadLabel, { color: theme.text.brandAccent }]}>
                            {busyDoc === item.docType
                              ? "Uploading…"
                              : item.status === "MISSING"
                                ? "Upload"
                                : "Update"}
                          </Text>
                        </RyvvPressableScale>
                      )}
                    </View>
                  );
                })}
              </View>
            </RyvvFadeSlide>
          </>
        ) : null}
      </RyvvPullToRefreshScrollView>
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
  sub: { fontSize: 13.5, lineHeight: 20, marginTop: 3 },
  notice: { borderRadius: 16, borderWidth: 1, padding: 12 },
  noticeText: { fontSize: 12.5, fontWeight: "700", lineHeight: 18 },
  capsule: { borderRadius: 22, borderWidth: 1, overflow: "hidden" },
  formCard: { padding: 16, gap: 12 },
  cityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12
  },
  cityTitle: { fontSize: 14, fontWeight: "800" },
  citySub: { fontSize: 11.5, marginTop: 1 },
  sectionLabel: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  tierTrack: { borderRadius: 14, borderWidth: 1 },
  tierBtn: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center" },
  tierText: { fontSize: 13, fontWeight: "700" },
  twoCol: { flexDirection: "row", gap: 10 },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 14.5,
    fontWeight: "600"
  },
  vehicleCard: { padding: 16, gap: 14 },
  vehTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  microLabel: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9 },
  vehName: { fontSize: 16.5, fontWeight: "800", marginTop: 1 },
  vehMeta: { fontSize: 12, marginTop: 2 },
  progressHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressLabel: { fontSize: 12, fontWeight: "600" },
  progressVal: { fontSize: 12, fontWeight: "800" },
  barTrack: { height: 7, borderRadius: 4, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 4 },
  checklistHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  sectionHeading: { fontSize: 15.5, fontWeight: "800" },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  docName: { fontSize: 14, fontWeight: "700" },
  uploadPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  uploadLabel: { fontSize: 12.5, fontWeight: "800" }
});
