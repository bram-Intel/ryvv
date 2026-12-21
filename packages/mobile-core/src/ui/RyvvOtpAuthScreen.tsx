import { useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType
} from "react-native";
import { ArrowRight, KeyRound, Mail, MessageSquare, Moon, ShieldCheck, Smartphone, Sun } from "lucide-react-native";
import type { OtpChannel } from "@ryvv/shared";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";
import { RyvvCard } from "./RyvvCard";

export function RyvvOtpAuthScreen({
  intendedRole,
  appSubtitle,
  headline,
  logoSource,
  onSuccess
}: {
  intendedRole: "RIDER" | "DRIVER";
  appSubtitle: string;
  headline: string;
  logoSource: ImageSourcePropType;
  onSuccess?: () => void;
}) {
  const { theme, isDark, toggleMode } = useRyvvTheme();
  const { api, setSession } = useRyvvAuth();

  const [channel, setChannel] = useState<OtpChannel>("WHATSAPP");
  const [target, setTarget] = useState("+2348091112233");
  const [fullName, setFullName] = useState("");
  const [step, setStep] = useState<"REQUEST" | "VERIFY">("REQUEST");
  const [code, setCode] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchChannel = (next: OtpChannel) => {
    setChannel(next);
    setStep("REQUEST");
    setError(null);
    setDevOtpHint(null);
    setCode("");
    if (next === "EMAIL") {
      setTarget(intendedRole === "DRIVER" ? "driver@ryvv.app" : "rider@ryvv.app");
    } else if (!target.startsWith("+") && !target.startsWith("0")) {
      setTarget("+2348091112233");
    }
  };

  const handleRequestOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.requestOtp({ channel, target: target.trim() });
      setStep("VERIFY");
      if (res.devOtpCode) {
        setDevOtpHint(res.devOtpCode);
        setCode(res.devOtpCode);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const session = await api.verifyOtp({
        channel,
        target: target.trim(),
        code: code.trim(),
        intendedRole,
        fullName: fullName.trim() || undefined
      });
      await setSession(session);
      onSuccess?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const channels: Array<{ id: OtpChannel; label: string; Icon: typeof MessageSquare }> = [
    { id: "WHATSAPP", label: "WhatsApp", Icon: MessageSquare },
    { id: "SMS", label: "SMS", Icon: Smartphone },
    { id: "EMAIL", label: "Email", Icon: Mail }
  ];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.root, { backgroundColor: theme.bg.canvas }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <View style={styles.brandRow}>
            <View style={styles.logoTile}>
              <Image source={logoSource} style={styles.logoImg} resizeMode="contain" />
            </View>
            <View>
              <Text style={[styles.brandTitle, { color: theme.text.primary }]}>
                {RYVV_BRAND.name}
              </Text>
              <Text style={[styles.brandSub, { color: theme.text.brandAccent }]}>
                {appSubtitle}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={toggleMode}
            accessibilityRole="button"
            accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
            style={[
              styles.themeBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            {isDark ? (
              <Sun size={18} color={theme.text.primary} />
            ) : (
              <Moon size={18} color={theme.text.primary} />
            )}
          </Pressable>
        </View>

        <Text style={[styles.headline, { color: theme.text.primary }]}>{headline}</Text>
        <Text style={[styles.tagline, { color: theme.text.muted }]}>
          {RYVV_BRAND.tagline} · Instant passwordless sign-in via WhatsApp, SMS fallback, or Email.
        </Text>

        <RyvvCard elevated style={styles.card}>
          {/* 3-channel switcher */}
          <View
            style={[
              styles.switcher,
              { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
            ]}
          >
            {channels.map(({ id, label, Icon }) => {
              const active = channel === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => switchChannel(id)}
                  accessibilityRole="button"
                  style={[
                    styles.switchBtn,
                    active && { backgroundColor: theme.brand.primary }
                  ]}
                >
                  <Icon
                    size={14}
                    color={active ? theme.text.onBrand : theme.text.secondary}
                  />
                  <Text
                    style={[
                      styles.switchLabel,
                      { color: active ? theme.text.onBrand : theme.text.secondary }
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {step === "REQUEST" ? (
            <View style={styles.form}>
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: theme.text.secondary }]}>
                  {channel === "EMAIL" ? "Email Address" : "Nigerian Phone Number"}
                </Text>
                <TextInput
                  value={target}
                  onChangeText={setTarget}
                  autoCapitalize="none"
                  keyboardType={channel === "EMAIL" ? "email-address" : "phone-pad"}
                  placeholder={channel === "EMAIL" ? "you@example.com" : "+234 809 111 2233"}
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

              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: theme.text.secondary }]}>
                  Full Name (optional for returning accounts)
                </Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder={intendedRole === "DRIVER" ? "Chinedu Okafor" : "Adaeze Bello"}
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

              {error ? (
                <View
                  style={[
                    styles.errorBox,
                    {
                      backgroundColor: theme.semantic.dangerBg,
                      borderColor: theme.semantic.dangerBorder
                    }
                  ]}
                >
                  <Text style={[styles.errorText, { color: theme.semantic.dangerText }]}>
                    {error}
                  </Text>
                </View>
              ) : null}

              <RyvvButton
                label={
                  channel === "WHATSAPP"
                    ? "Send WhatsApp Code"
                    : channel === "SMS"
                      ? "Send SMS Code"
                      : "Send Email Code"
                }
                loading={loading}
                disabled={target.trim().length < 5}
                onPress={() => void handleRequestOtp()}
                rightIcon={<ArrowRight size={16} color={theme.text.onBrand} />}
              />
            </View>
          ) : (
            <View style={styles.form}>
              {devOtpHint ? (
                <View
                  style={[
                    styles.devHint,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.devHintLabel, { color: theme.text.secondary }]}>
                    Dev OTP Code
                  </Text>
                  <Text style={[styles.devHintCode, { color: theme.text.brandAccent }]}>
                    {devOtpHint}
                  </Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <View style={styles.codeLabelRow}>
                  <KeyRound size={14} color={theme.brand.primary} />
                  <Text style={[styles.fieldLabel, { color: theme.text.secondary }]}>
                    Enter 6-Digit Verification Code
                  </Text>
                </View>
                <TextInput
                  value={code}
                  onChangeText={(txt) => setCode(txt.replace(/\D/g, "").slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="123456"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.codeInput,
                    {
                      backgroundColor: theme.bg.canvas,
                      borderColor: theme.border.strong,
                      color: theme.text.primary
                    }
                  ]}
                />
              </View>

              {error ? (
                <View
                  style={[
                    styles.errorBox,
                    {
                      backgroundColor: theme.semantic.dangerBg,
                      borderColor: theme.semantic.dangerBorder
                    }
                  ]}
                >
                  <Text style={[styles.errorText, { color: theme.semantic.dangerText }]}>
                    {error}
                  </Text>
                </View>
              ) : null}

              <RyvvButton
                label="Verify & Continue"
                loading={loading}
                disabled={code.length !== 6}
                onPress={() => void handleVerifyOtp()}
                rightIcon={<ArrowRight size={16} color={theme.text.onBrand} />}
              />

              <RyvvButton
                label="Change channel or number"
                variant="ghost"
                onPress={() => {
                  setStep("REQUEST");
                  setError(null);
                }}
              />
            </View>
          )}
        </RyvvCard>

        <View style={styles.footerRow}>
          <ShieldCheck size={14} color={theme.semantic.successText} />
          <Text style={[styles.footerText, { color: theme.text.muted }]}>
            Encrypted device storage · Rotated refresh sessions · NDPR compliant
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 32,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center"
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoTile: {
    width: 46,
    height: 46,
    borderRadius: RYVV_RADII.input,
    backgroundColor: "#FFFFFF",
    padding: 5,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(15, 23, 42, 0.08)"
  },
  logoImg: { width: "100%", height: "100%" },
  brandTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  brandSub: { fontSize: 12, fontWeight: "700", marginTop: 2 },
  themeBtn: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  headline: { fontSize: 28, fontWeight: "800", letterSpacing: -0.6, lineHeight: 34 },
  tagline: { fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 22 },
  card: { borderRadius: RYVV_RADII.container, padding: 18 },
  switcher: {
    flexDirection: "row",
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    padding: 4,
    gap: 4
  },
  switchBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6
  },
  switchLabel: { fontSize: 12, fontWeight: "700" },
  form: { marginTop: 18, gap: 14 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "600" },
  codeLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: {
    minHeight: 48,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600"
  },
  codeInput: {
    minHeight: 54,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 10,
    textAlign: "center"
  },
  devHint: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: RYVV_RADII.input,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  devHintLabel: { fontSize: 12, fontWeight: "600" },
  devHintCode: { fontSize: 16, fontWeight: "800", letterSpacing: 4 },
  errorBox: {
    borderWidth: 1,
    borderRadius: RYVV_RADII.input,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  errorText: { fontSize: 12, fontWeight: "600" },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 22
  },
  footerText: { fontSize: 11, fontWeight: "500" }
});
