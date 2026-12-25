import { useRef, useState, type ComponentRef } from "react";
import {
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
import { ArrowLeft, Mail, MessageSquare, Smartphone } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import type { OtpChannel } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";

/**
 * Calm, Bolt-grade progressive 1-question-per-screen authentication flow:
 * 1. Enter phone (+234) or switch to Email — clean whitespace, zero clutter.
 * 2. Enter 6-digit verification code with individual focus boxes.
 * 3. Name capture (only shown once for brand-new accounts).
 */
export function RyvvOtpAuthScreen({
  intendedRole,
  onSuccess,
  onBack,
  onGoogleIdTokenRequest
}: {
  intendedRole: "RIDER" | "DRIVER";
  appSubtitle?: string;
  headline?: string;
  logoSource?: ImageSourcePropType;
  onSuccess?: (isNewUser: boolean) => void;
  onBack?: () => void;
  /** Optional native Google OAuth provider callback returning a Google ID token */
  onGoogleIdTokenRequest?: () => Promise<string | null>;
}) {
  const { theme } = useRyvvTheme();
  const { api, setSession, updateUser } = useRyvvAuth();

  const [channel, setChannel] = useState<OtpChannel>("WHATSAPP");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"INPUT" | "OTP" | "NAME">("INPUT");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const otpInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const resolvedTarget = () => {
    if (channel === "EMAIL") return email.trim().toLowerCase();
    const digits = phoneLocal.replace(/\D/g, "");
    if (digits.startsWith("234")) return `+${digits}`;
    if (digits.startsWith("0")) return `+234${digits.slice(1)}`;
    return `+234${digits}`;
  };

  const canSend =
    channel === "EMAIL"
      ? email.trim().includes("@") && email.trim().includes(".")
      : phoneLocal.replace(/\D/g, "").length >= 10;

  const handleRequestOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const target = resolvedTarget();
      const res = await api.requestOtp({ channel, target });
      setStep("OTP");
      if (res.devOtpCode) {
        setDevOtpHint(res.devOtpCode);
        setCode(res.devOtpCode);
      } else {
        setCode("");
      }
      setTimeout(() => otpInputRef.current?.focus(), 180);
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
        target: resolvedTarget(),
        code: code.trim(),
        intendedRole
      });
      await setSession(session);
      if (!session.user.fullName) {
        setStep("NAME");
      } else {
        onSuccess?.(false);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveName = async () => {
    const trimmed = fullName.trim();
    if (trimmed.length < 2) {
      onSuccess?.(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const updated = await api.updateProfile({ fullName: trimmed });
      await updateUser({ fullName: updated.fullName });
      onSuccess?.(true);
    } catch {
      await updateUser({ fullName: trimmed });
      onSuccess?.(true);
    } finally {
      setLoading(false);
    }
  };

  const handleGooglePress = async () => {
    setError(null);
    setInfoNotice(null);
    if (!onGoogleIdTokenRequest) {
      setInfoNotice(
        "One-tap Google Sign-In activates in the standalone app build. Please continue with WhatsApp or Email for now."
      );
      return;
    }
    setLoading(true);
    try {
      const idToken = await onGoogleIdTokenRequest();
      if (!idToken) return;
      const session = await api.signInWithGoogle({
        idToken,
        intendedRole,
        deviceInfo: `${Platform.OS}-ryvv`
      });
      await setSession(session);
      if (!session.user.fullName) {
        setStep("NAME");
      } else {
        onSuccess?.(session.isNewUser);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleBackPress = () => {
    setError(null);
    if (step === "OTP") {
      setStep("INPUT");
      return;
    }
    if (step === "NAME") {
      onSuccess?.(true);
      return;
    }
    onBack?.();
  };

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
        {/* Minimal top navigation bar */}
        <View style={styles.navBar}>
          {onBack || step !== "INPUT" ? (
            <Pressable
              onPress={handleBackPress}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={styles.backBtn}
            >
              <ArrowLeft size={22} color={theme.text.primary} />
            </Pressable>
          ) : (
            <View style={styles.backBtn} />
          )}
        </View>

        {/* STEP 1: ENTER NUMBER OR EMAIL */}
        {step === "INPUT" ? (
          <View style={styles.stage}>
            <View style={styles.mainContent}>
              <Text style={[styles.title, { color: theme.text.primary }]}>
                {channel === "EMAIL" ? "Enter your email" : "Enter your number"}
              </Text>

              <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                {channel === "WHATSAPP"
                  ? "We'll send a 6-digit verification code on your WhatsApp."
                  : channel === "SMS"
                    ? "We'll send a 6-digit verification code via SMS."
                    : "We'll email a 6-digit verification code for instant sign-in."}
              </Text>

              {channel === "EMAIL" ? (
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="name@example.com"
                  placeholderTextColor={theme.text.muted}
                  style={[
                    styles.singleInput,
                    {
                      backgroundColor: theme.bg.surface,
                      borderColor: theme.brand.primary,
                      color: theme.text.primary
                    }
                  ]}
                />
              ) : (
                <View style={styles.phoneRow}>
                  <View
                    style={[
                      styles.countryPill,
                      { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                    ]}
                  >
                    <Text style={styles.flag}>🇳🇬</Text>
                    <Text style={[styles.dialCode, { color: theme.text.primary }]}>+234</Text>
                  </View>

                  <TextInput
                    value={phoneLocal}
                    onChangeText={setPhoneLocal}
                    keyboardType="phone-pad"
                    placeholder="809 111 2233"
                    placeholderTextColor={theme.text.muted}
                    style={[
                      styles.phoneInput,
                      {
                        backgroundColor: theme.bg.canvas,
                        borderColor: theme.brand.primary,
                        color: theme.text.primary
                      }
                    ]}
                  />
                </View>
              )}

              {error ? (
                <Text style={[styles.errorText, { color: theme.semantic.dangerText }]}>
                  {error}
                </Text>
              ) : null}

              {infoNotice ? (
                <View
                  style={[
                    styles.infoBox,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.infoBoxText, { color: theme.text.secondary }]}>
                    {infoNotice}
                  </Text>
                </View>
              ) : null}

              {/* Calm "Or" divider + alternative channels */}
              <View style={styles.dividerRow}>
                <View style={[styles.hairline, { backgroundColor: theme.border.subtle }]} />
                <Text style={[styles.orText, { color: theme.text.muted }]}>Or</Text>
                <View style={[styles.hairline, { backgroundColor: theme.border.subtle }]} />
              </View>

              <View style={styles.altStack}>
                <Pressable
                  disabled={loading}
                  onPress={() => void handleGooglePress()}
                  accessibilityRole="button"
                  accessibilityLabel="Continue with Google"
                  style={[
                    styles.altPill,
                    { borderColor: theme.border.strong, backgroundColor: theme.bg.canvas }
                  ]}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24">
                    <Path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <Path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <Path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <Path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </Svg>
                  <Text style={[styles.altPillText, { color: theme.text.primary }]}>
                    Continue with Google
                  </Text>
                </Pressable>

                {channel !== "WHATSAPP" ? (
                  <Pressable
                    onPress={() => {
                      setChannel("WHATSAPP");
                      setError(null);
                    }}
                    style={[
                      styles.altPill,
                      { borderColor: theme.border.strong, backgroundColor: theme.bg.canvas }
                    ]}
                  >
                    <MessageSquare size={18} color={theme.brand.primary} />
                    <Text style={[styles.altPillText, { color: theme.text.primary }]}>
                      Continue with WhatsApp
                    </Text>
                  </Pressable>
                ) : null}

                {channel !== "SMS" ? (
                  <Pressable
                    onPress={() => {
                      setChannel("SMS");
                      setError(null);
                    }}
                    style={[
                      styles.altPill,
                      { borderColor: theme.border.strong, backgroundColor: theme.bg.canvas }
                    ]}
                  >
                    <Smartphone size={18} color={theme.text.secondary} />
                    <Text style={[styles.altPillText, { color: theme.text.primary }]}>
                      Send code via SMS instead
                    </Text>
                  </Pressable>
                ) : null}

                {channel !== "EMAIL" ? (
                  <Pressable
                    onPress={() => {
                      setChannel("EMAIL");
                      setError(null);
                    }}
                    style={[
                      styles.altPill,
                      { borderColor: theme.border.strong, backgroundColor: theme.bg.canvas }
                    ]}
                  >
                    <Mail size={18} color={theme.text.secondary} />
                    <Text style={[styles.altPillText, { color: theme.text.primary }]}>
                      Continue with Email
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.bottomDock}>
              <RyvvButton
                label="Continue"
                loading={loading}
                disabled={!canSend}
                onPress={() => void handleRequestOtp()}
              />
              <Text style={[styles.legalText, { color: theme.text.muted }]}>
                By continuing, you agree to RYVV&apos;s Terms &amp; Conditions and acknowledge our
                Privacy Policy.
              </Text>
            </View>
          </View>
        ) : null}

        {/* STEP 2: 6-BOX OTP CODE ENTRY */}
        {step === "OTP" ? (
          <View style={styles.stage}>
            <View style={styles.mainContent}>
              <Text style={[styles.title, { color: theme.text.primary }]}>
                Enter the 6-digit code
              </Text>
              <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                Sent via {channel === "EMAIL" ? "Email" : channel === "SMS" ? "SMS" : "WhatsApp"} to{" "}
                <Text style={{ fontWeight: "700", color: theme.text.primary }}>
                  {resolvedTarget()}
                </Text>
              </Text>

              {devOtpHint ? (
                <View
                  style={[
                    styles.devHintPill,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.devHintLabel, { color: theme.text.secondary }]}>
                    Test code
                  </Text>
                  <Text style={[styles.devHintVal, { color: theme.brand.primary }]}>
                    {devOtpHint}
                  </Text>
                </View>
              ) : null}

              {/* Individual 6-digit visual boxes backed by accessible hidden input */}
              <Pressable
                onPress={() => otpInputRef.current?.focus()}
                style={styles.otpBoxesRow}
              >
                {[0, 1, 2, 3, 4, 5].map((idx) => {
                  const char = code[idx] ?? "";
                  const focused = code.length === idx || (code.length === 6 && idx === 5);
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.otpCell,
                        {
                          backgroundColor: theme.bg.surface,
                          borderColor: focused
                            ? theme.brand.primary
                            : char
                              ? theme.border.strong
                              : theme.border.subtle
                        }
                      ]}
                    >
                      <Text style={[styles.otpDigit, { color: theme.text.primary }]}>{char}</Text>
                    </View>
                  );
                })}
              </Pressable>

              <TextInput
                ref={otpInputRef}
                value={code}
                onChangeText={(txt) => setCode(txt.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                style={styles.hiddenInput}
              />

              {error ? (
                <Text style={[styles.errorText, { color: theme.semantic.dangerText }]}>
                  {error}
                </Text>
              ) : null}

              {infoNotice ? (
                <View
                  style={[
                    styles.infoBox,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Text style={[styles.infoBoxText, { color: theme.text.secondary }]}>
                    {infoNotice}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleRequestOtp()}
                disabled={loading}
                style={styles.resendBtn}
              >
                <Text style={[styles.resendText, { color: theme.text.brandAccent }]}>
                  Didn&apos;t receive a code? Resend
                </Text>
              </Pressable>
            </View>

            <View style={styles.bottomDock}>
              <RyvvButton
                label="Verify & Continue"
                loading={loading}
                disabled={code.length !== 6}
                onPress={() => void handleVerifyOtp()}
              />
            </View>
          </View>
        ) : null}

        {/* STEP 3: NEW USER NAME CAPTURE */}
        {step === "NAME" ? (
          <View style={styles.stage}>
            <View style={styles.mainContent}>
              <Text style={[styles.title, { color: theme.text.primary }]}>
                What&apos;s your name?
              </Text>
              <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                So your {intendedRole === "DRIVER" ? "riders" : "drivers"} know who they&apos;re
                meeting at pickup.
              </Text>

              <TextInput
                value={fullName}
                onChangeText={setFullName}
                autoFocus
                placeholder={intendedRole === "DRIVER" ? "Chinedu Okafor" : "Adaeze Bello"}
                placeholderTextColor={theme.text.muted}
                style={[
                  styles.singleInput,
                  {
                    backgroundColor: theme.bg.canvas,
                    borderColor: theme.brand.primary,
                    color: theme.text.primary
                  }
                ]}
              />
            </View>

            <View style={styles.bottomDock}>
              <RyvvButton
                label="Continue"
                loading={loading}
                disabled={fullName.trim().length < 2}
                onPress={() => void handleSaveName()}
              />
              <RyvvButton label="Skip for now" variant="ghost" onPress={() => onSuccess?.(true)} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 48,
    paddingBottom: 28,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  navBar: {
    height: 44,
    justifyContent: "center",
    marginBottom: 16
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: "center"
  },
  stage: {
    flex: 1,
    justifyContent: "space-between",
    gap: 28
  },
  mainContent: { gap: 16 },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    lineHeight: 34
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22
  },
  phoneRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6
  },
  countryPill: {
    minHeight: 54,
    paddingHorizontal: 14,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  flag: { fontSize: 18 },
  dialCode: { fontSize: 15, fontWeight: "700" },
  phoneInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    fontSize: 17,
    fontWeight: "600"
  },
  singleInput: {
    minHeight: 54,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    fontSize: 16,
    fontWeight: "600",
    marginTop: 6
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginVertical: 8
  },
  hairline: { flex: 1, height: 1 },
  orText: { fontSize: 13, fontWeight: "500" },
  altStack: { gap: 10 },
  altPill: {
    minHeight: 52,
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 18
  },
  altPillText: { fontSize: 15, fontWeight: "700" },
  devHintPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  devHintLabel: { fontSize: 12, fontWeight: "600" },
  devHintVal: { fontSize: 16, fontWeight: "800", letterSpacing: 4 },
  otpBoxesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 8
  },
  otpCell: {
    flex: 1,
    height: 56,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center"
  },
  otpDigit: { fontSize: 22, fontWeight: "800" },
  hiddenInput: {
    position: "absolute",
    opacity: 0.01,
    height: 1,
    width: 1
  },
  resendBtn: { paddingVertical: 8 },
  resendText: { fontSize: 14, fontWeight: "700" },
  errorText: { fontSize: 13, fontWeight: "600", lineHeight: 18 },
  infoBox: {
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  infoBoxText: { fontSize: 13, fontWeight: "500", lineHeight: 19 },
  bottomDock: { gap: 12, paddingTop: 12 },
  legalText: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: 8
  }
});
