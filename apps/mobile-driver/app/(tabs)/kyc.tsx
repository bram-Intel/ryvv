import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { CheckCircle2, FileUp, ShieldCheck } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvApiError,
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  useRyvvAuth,
  useRyvvTheme,
  type DriverMeResponse
} from "@ryvv/mobile-core";

export default function DriverKycScreen() {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();

  const [profile, setProfile] = useState<DriverMeResponse | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  // Onboarding vehicle form
  const [zoneSlug, setZoneSlug] = useState<"lagos" | "abuja">("lagos");
  const [categoryCode, setCategoryCode] = useState<"ECONOMY" | "COMFORT" | "EXECUTIVE">("ECONOMY");
  const [make, setMake] = useState("Toyota");
  const [model, setModel] = useState("Corolla");
  const [year, setYear] = useState("2018");
  const [color, setColor] = useState("Silver");
  const [plateNumber, setPlateNumber] = useState("LSR-428-KY");
  const [engineCc, setEngineCc] = useState("1800");

  const [busyDoc, setBusyDoc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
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
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleOnboard = async () => {
    setLoading(true);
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
        text: "Vehicle registered! Upload your required state KYC documents below."
      });
      await loadProfile();
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  };

  const handleUploadDoc = async (docType: string) => {
    setBusyDoc(docType);
    setNotice(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.7
      });

      if (picked.canceled) return;
      const asset = picked.assets[0];
      if (!asset) return;
      const contentType = asset.mimeType ?? "image/jpeg";

      // 1. Obtain native SigV4 Cloudflare R2 presigned upload URL
      const presigned = await api.presignDocumentUpload(docType, contentType);

      // 2. Upload image directly to R2 when live credentials are configured
      if (!presigned.uploadUrl.includes("localhost-r2-placeholder")) {
        const blob = await fetch(asset.uri).then((r) => r.blob());
        await fetch(presigned.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: blob
        });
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
        text: `${docType} uploaded. Current verification status: ${submitted.driverStatus}.`
      });
      await loadProfile();
    } catch (err) {
      setNotice({ kind: "err", text: (err as Error).message });
    } finally {
      setBusyDoc(null);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text.primary }]}>KYC & Vehicle Compliance</Text>
        <Text style={[styles.sub, { color: theme.text.muted }]}>
          State-specific driver verification for Lagos (7 docs, ≥1300cc) and Abuja (5 docs).
        </Text>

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

        {needsOnboarding ? (
          <RyvvCard elevated style={styles.formCard}>
            <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
              1. Operating City
            </Text>
            <View style={styles.chipRow}>
              {(["lagos", "abuja"] as const).map((slug) => {
                const active = zoneSlug === slug;
                return (
                  <Pressable
                    key={slug}
                    onPress={() => setZoneSlug(slug)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.brand.primary : theme.bg.canvas,
                        borderColor: active ? theme.brand.primary : theme.border.strong
                      }
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.text.onBrand : theme.text.primary }
                      ]}
                    >
                      {slug === "lagos" ? "Lagos (≥1300cc)" : "Abuja FCT"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
              2. Vehicle Tier
            </Text>
            <View style={styles.chipRow}>
              {(["ECONOMY", "COMFORT", "EXECUTIVE"] as const).map((code) => {
                const active = categoryCode === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCategoryCode(code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.brand.primary : theme.bg.canvas,
                        borderColor: active ? theme.brand.primary : theme.border.strong
                      }
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.text.onBrand : theme.text.primary }
                      ]}
                    >
                      {code === "ECONOMY" ? "RYVV Go" : code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.twoCol}>
              <TextInput
                value={make}
                onChangeText={setMake}
                placeholder="Make (e.g. Toyota)"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
              <TextInput
                value={model}
                onChangeText={setModel}
                placeholder="Model (e.g. Corolla)"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
            </View>

            <View style={styles.twoCol}>
              <TextInput
                value={year}
                onChangeText={setYear}
                keyboardType="number-pad"
                placeholder="Year"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
              <TextInput
                value={color}
                onChangeText={setColor}
                placeholder="Color"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
            </View>

            <View style={styles.twoCol}>
              <TextInput
                value={plateNumber}
                onChangeText={setPlateNumber}
                autoCapitalize="characters"
                placeholder="Plate Number"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
              <TextInput
                value={engineCc}
                onChangeText={setEngineCc}
                keyboardType="number-pad"
                placeholder="Engine CC (≥1300)"
                placeholderTextColor={theme.text.muted}
                style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
              />
            </View>

            <RyvvButton
              label="Register Vehicle & Continue"
              loading={loading}
              onPress={() => void handleOnboard()}
            />
          </RyvvCard>
        ) : profile ? (
          <>
            {/* Registered Vehicle Summary */}
            <RyvvCard elevated brandBorder style={styles.vehicleCard}>
              <View style={styles.vehTop}>
                <View>
                  <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                    {profile.zone?.name ?? "REGISTERED VEHICLE"}
                  </Text>
                  <Text style={[styles.vehName, { color: theme.text.primary }]}>
                    {profile.vehicles[0]
                      ? `${profile.vehicles[0].year} ${profile.vehicles[0].make} ${profile.vehicles[0].model}`
                      : "Primary Vehicle"}
                  </Text>
                  <Text style={[styles.vehMeta, { color: theme.text.muted }]}>
                    {profile.vehicles[0]?.plateNumber ?? "—"} · {profile.vehicles[0]?.color ?? "—"} ·{" "}
                    {profile.vehicles[0]?.engineCc ? `${profile.vehicles[0].engineCc}cc` : "Verified"}
                  </Text>
                </View>
                <RyvvBadge
                  label={profile.driver.status}
                  tone={profile.driver.status === "APPROVED" ? "success" : "info"}
                />
              </View>
            </RyvvCard>

            {/* Dynamic State KYC Document Checklist */}
            <View style={styles.docsList}>
              <View style={styles.checklistHead}>
                <ShieldCheck size={16} color={theme.brand.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
                  Required Documents ({profile.kycChecklist.length})
                </Text>
              </View>

              {profile.kycChecklist.map((item) => {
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
                  <RyvvCard key={item.docType} style={styles.docRow}>
                    <View style={styles.docInner}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={[styles.docName, { color: theme.text.primary }]}>
                          {item.docType.replace(/_/g, " ")}
                        </Text>
                        <RyvvBadge label={item.status} tone={tone} />
                      </View>

                      {isApproved ? (
                        <CheckCircle2 size={22} color={theme.semantic.successText} />
                      ) : (
                        <RyvvButton
                          label={item.status === "MISSING" ? "Upload" : "Replace"}
                          variant="secondary"
                          loading={busyDoc === item.docType}
                          onPress={() => void handleUploadDoc(item.docType)}
                          leftIcon={<FileUp size={15} color={theme.text.primary} />}
                          style={styles.uploadBtn}
                        />
                      )}
                    </View>
                  </RyvvCard>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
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
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  sub: { fontSize: 13, lineHeight: 19 },
  notice: { borderWidth: 1, borderRadius: RYVV_RADII.input, padding: 12 },
  noticeText: { fontSize: 12, fontWeight: "600", lineHeight: 17 },
  formCard: { borderRadius: RYVV_RADII.container, gap: 12 },
  sectionTitle: { fontSize: 14, fontWeight: "800" },
  chipRow: { flexDirection: "row", gap: 8 },
  chip: {
    flex: 1,
    minHeight: 42,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8
  },
  chipText: { fontSize: 12, fontWeight: "700" },
  twoCol: { flexDirection: "row", gap: 8, width: "100%" },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: "600"
  },
  vehicleCard: { borderRadius: RYVV_RADII.container },
  vehTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  vehName: { fontSize: 18, fontWeight: "800", marginTop: 3 },
  vehMeta: { fontSize: 12, marginTop: 2 },
  docsList: { gap: 10 },
  checklistHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  docRow: { padding: 14 },
  docInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  docName: { fontSize: 14, fontWeight: "800" },
  uploadBtn: { minHeight: 40, paddingHorizontal: 14, paddingVertical: 8 }
});
