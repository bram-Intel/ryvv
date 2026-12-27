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
import { ArrowLeft, ChevronRight, Mail, MessageSquare, Smartphone } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import type { OtpChannel } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";
import { RyvvIconBadge } from "./RyvvIcons";
import { RyvvFadeSlide, RyvvPressableScale, RyvvValuePop } from "./RyvvMotion";

/**
 * Signature RYVV Progressive Authentication Flow:
 * - Sculpted unified floating-label architectural input (seamless NG +234 dial code + live input)
 * - Tactile elevated channel cards with squircle badges
 * - 6-box verification code with electric focus states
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
  onGoogleIdTokenRequest?: () => Promise<string | null>;
}) {
  const { theme, isDark } = useRyvvTheme();
  const { api, setSession, updateUser } = useRyvvAuth();

  const [channel, setChannel] = useState<OtpChannel>("WHATSAPP");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [email, setEmail] = useState("");
  const [fieldFocused, setFieldFocused] = useState(false);
  const [step, setStep] = useState<"INPUT" | "OTP" | "NAME">("INPUT");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const emailInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const phoneInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const nameInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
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
    setInfoNotice(null);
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
        "One-tap Google Sign-In activates in the standalone app build. Continue with WhatsApp or Email for instant access now."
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
    setInfoNotice(null);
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
        {/* Minimal top bar with sculpted back squircle + subtle step progress bar */}
        <View style={styles.navBar}>
          {onBack || step !== "INPUT" ? (
            <Pressable
              onPress={handleBackPress}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={[
                styles.backBtn,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <ArrowLeft size={19} color={theme.text.primary} />
            </Pressable>
          ) : (
            <View style={{ width: 42 }} />
          )}

          <View style={styles.stepMeter}>
            {(["INPUT", "OTP", "NAME"] as const).map((s, idx) => {
              const currentIdx = step === "INPUT" ? 0 : step === "OTP" ? 1 : 2;
              const active = idx <= currentIdx;
              return (
                <View
                  key={s}
                  style={[
                    styles.stepBar,
                    {
                      width: idx === currentIdx ? 26 : 10,
                      backgroundColor: active ? theme.brand.velocitySky : theme.border.subtle
                    }
                  ]}
                />
              );
            })}
          </View>
          <View style={{ width: 42 }} />
        </View>

        {/* STEP 1: ARCHITECTURAL UNIFIED INPUT */}
        {step === "INPUT" ? (
          <RyvvFadeSlide key={`step-${step}-${channel}`} distance={14} duration={320} style={styles.stage}>
            <View style={styles.mainContent}>
              <View style={styles.headingBlock}>
                <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                  {intendedRole === "DRIVER" ? "RYVV DRIVER ACCESS" : "WELCOME TO RYVV"}
                </Text>
                <Text style={[styles.title, { color: theme.text.primary }]}>
                  {channel === "EMAIL" ? "Enter your email" : "Enter your number"}
                </Text>
                <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                  {channel === "WHATSAPP"
                    ? "We'll send a 6-digit verification code on WhatsApp."
                    : channel === "SMS"
                      ? "We'll send a 6-digit verification code via SMS."
                      : "We'll email a 6-digit verification code for instant sign-in."}
                </Text>
              </View>

              {/* Signature RYVV Unified Sculpted Field (tap anywhere in card to focus) */}
              <Pressable
                onPress={() => {
                  if (channel === "EMAIL") {
                    emailInputRef.current?.focus();
                  } else {
                    phoneInputRef.current?.focus();
                  }
                }}
                style={[
                  styles.unifiedField,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: fieldFocused ? theme.brand.velocitySky : theme.border.strong,
                    shadowColor: fieldFocused ? theme.brand.gradientFrom : "transparent",
                    shadowOpacity: fieldFocused ? 0.22 : 0,
                    shadowRadius: 14,
                    shadowOffset: { width: 0, height: 4 }
                  }
                ]}
              >
                <Text style={[styles.fieldMicroLabel, { color: fieldFocused ? theme.text.brandAccent : theme.text.muted }]}>
                  {channel === "EMAIL"
                    ? "EMAIL ADDRESS"
                    : channel === "WHATSAPP"
                      ? "NIGERIA MOBILE · WHATSAPP"
                      : "NIGERIA MOBILE · SMS"}
                </Text>

                {channel === "EMAIL" ? (
                  <TextInput
                    ref={emailInputRef}
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFieldFocused(true)}
                    onBlur={() => setFieldFocused(false)}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    returnKeyType="done"
                    placeholder="name@example.com"
                    placeholderTextColor={theme.text.muted}
                    style={[styles.unifiedInputFull, { color: theme.text.primary }]}
                  />
                ) : (
                  <View style={styles.unifiedPhoneRow}>
                    <View
                      style={[
                        styles.prefixChip,
                        {
                          backgroundColor: isDark
                            ? "rgba(24, 160, 251, 0.14)"
                            : theme.bg.subtleTint,
                          borderColor: theme.border.brand
                        }
                      ]}
                    >
                      <Text style={[styles.prefixIso, { color: theme.text.brandAccent }]}>NG</Text>
                      <Text style={[styles.prefixDial, { color: theme.text.primary }]}>+234</Text>
                    </View>

                    <View style={[styles.verticalSep, { backgroundColor: theme.border.subtle }]} />

                    <TextInput
                      ref={phoneInputRef}
                      value={phoneLocal}
                      onChangeText={setPhoneLocal}
                      onFocus={() => setFieldFocused(true)}
                      onBlur={() => setFieldFocused(false)}
                      keyboardType="phone-pad"
                      returnKeyType="done"
                      placeholder="809 111 2233"
                      placeholderTextColor={theme.text.muted}
                      style={[styles.unifiedInputText, { color: theme.text.primary }]}
                    />
                  </View>
                )}
              </Pressable>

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

              {/* Quiet Section Divider */}
              <View style={styles.dividerRow}>
                <View style={[styles.hairline, { backgroundColor: theme.border.subtle }]} />
                <Text style={[styles.orText, { color: theme.text.muted }]}>OTHER WAYS TO SIGN IN</Text>
                <View style={[styles.hairline, { backgroundColor: theme.border.subtle }]} />
              </View>

              {/* Sculpted Alternative Sign-In Cards */}
              <View style={styles.altStack}>
                <RyvvPressableScale
                  disabled={loading}
                  onPress={() => void handleGooglePress()}
                  accessibilityRole="button"
                  accessibilityLabel="Continue with Google"
                  style={[
                    styles.altCard,
                    { borderColor: theme.border.subtle, backgroundColor: theme.bg.surface }
                  ]}
                >
                  <RyvvIconBadge tone="neutral" size={38}>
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
                  </RyvvIconBadge>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.altCardTitle, { color: theme.text.primary }]}>
                      Continue with Google
                    </Text>
                    <Text style={[styles.altCardSub, { color: theme.text.muted }]}>
                      One-tap verified account sign-in
                    </Text>
                  </View>
                  <ChevronRight size={17} color={theme.text.muted} />
                </RyvvPressableScale>

                {channel !== "WHATSAPP" ? (
                  <RyvvPressableScale
                    onPress={() => {
                      setChannel("WHATSAPP");
                      setError(null);
                      setInfoNotice(null);
                    }}
                    style={[
                      styles.altCard,
                      { borderColor: theme.border.subtle, backgroundColor: theme.bg.surface }
                    ]}
                  >
                    <RyvvIconBadge tone="brand" size={38}>
                      <MessageSquare size={17} color={theme.text.brandAccent} />
                    </RyvvIconBadge>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.altCardTitle, { color: theme.text.primary }]}>
                        Continue with WhatsApp
                      </Text>
                      <Text style={[styles.altCardSub, { color: theme.text.muted }]}>
                        Fastest 6-digit code in Nigeria
                      </Text>
                    </View>
                    <ChevronRight size={17} color={theme.text.muted} />
                  </RyvvPressableScale>
                ) : null}

                {channel !== "EMAIL" ? (
                  <RyvvPressableScale
                    onPress={() => {
                      setChannel("EMAIL");
                      setError(null);
                      setInfoNotice(null);
                      setTimeout(() => emailInputRef.current?.focus(), 120);
                    }}
                    style={[
                      styles.altCard,
                      { borderColor: theme.border.subtle, backgroundColor: theme.bg.surface }
                    ]}
                  >
                    <RyvvIconBadge tone="brand" size={38}>
                      <Mail size={17} color={theme.text.brandAccent} />
                    </RyvvIconBadge>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.altCardTitle, { color: theme.text.primary }]}>
                        Continue with Email
                      </Text>
                      <Text style={[styles.altCardSub, { color: theme.text.muted }]}>
                        Instant code to your inbox
                      </Text>
                    </View>
                    <ChevronRight size={17} color={theme.text.muted} />
                  </RyvvPressableScale>
                ) : null}

                {channel !== "SMS" ? (
                  <RyvvPressableScale
                    onPress={() => {
                      setChannel("SMS");
                      setError(null);
                      setInfoNotice(null);
                    }}
                    style={[
                      styles.altCard,
                      { borderColor: theme.border.subtle, backgroundColor: theme.bg.surface }
                    ]}
                  >
                    <RyvvIconBadge tone="neutral" size={38}>
                      <Smartphone size={17} color={theme.text.secondary} />
                    </RyvvIconBadge>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.altCardTitle, { color: theme.text.primary }]}>
                        Send code via SMS
                      </Text>
                      <Text style={[styles.altCardSub, { color: theme.text.muted }]}>
                        Standard mobile fallback
                      </Text>
                    </View>
                    <ChevronRight size={17} color={theme.text.muted} />
                  </RyvvPressableScale>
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
                By continuing, you agree to RYVV&apos;s Terms &amp; Conditions and Privacy Policy.
              </Text>
            </View>
          </RyvvFadeSlide>
        ) : null}

        {/* STEP 2: 6-BOX OTP CODE ENTRY */}
        {step === "OTP" ? (
          <RyvvFadeSlide key="step-OTP" distance={16} duration={340} style={styles.stage}>
            <View style={styles.mainContent}>
              <View style={styles.headingBlock}>
                <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>VERIFICATION</Text>
                <Text style={[styles.title, { color: theme.text.primary }]}>
                  Enter the 6-digit code
                </Text>
                <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                  Sent via {channel === "EMAIL" ? "Email" : channel === "SMS" ? "SMS" : "WhatsApp"} to{" "}
                  <Text style={{ fontWeight: "700", color: theme.text.primary }}>
                    {resolvedTarget()}
                  </Text>
                </Text>
              </View>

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
                  <Text style={[styles.devHintVal, { color: theme.text.brandAccent }]}>
                    {devOtpHint}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => otpInputRef.current?.focus()}
                style={styles.otpBoxesRow}
              >
                {[0, 1, 2, 3, 4, 5].map((idx) => {
                  const char = code[idx] ?? "";
                  const focused = code.length === idx || (code.length === 6 && idx === 5);
                  return (
                    <RyvvValuePop key={idx} triggerKey={char} style={{ flex: 1 }}>
                      <View
                        style={[
                          styles.otpCell,
                          {
                            backgroundColor: theme.bg.surface,
                            borderColor: focused
                              ? theme.brand.velocitySky
                              : char
                                ? theme.border.strong
                                : theme.border.subtle
                          }
                        ]}
                      >
                        <Text style={[styles.otpDigit, { color: theme.text.primary }]}>{char}</Text>
                      </View>
                    </RyvvValuePop>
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
          </RyvvFadeSlide>
        ) : null}

        {/* STEP 3: NEW USER NAME CAPTURE */}
        {step === "NAME" ? (
          <RyvvFadeSlide key="step-NAME" distance={16} duration={340} style={styles.stage}>
            <View style={styles.mainContent}>
              <View style={styles.headingBlock}>
                <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>ALMOST DONE</Text>
                <Text style={[styles.title, { color: theme.text.primary }]}>
                  What&apos;s your name?
                </Text>
                <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
                  So your {intendedRole === "DRIVER" ? "riders" : "drivers"} know who they&apos;re
                  meeting at pickup.
                </Text>
              </View>

              <Pressable
                onPress={() => nameInputRef.current?.focus()}
                style={[
                  styles.unifiedField,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: fieldFocused ? theme.brand.velocitySky : theme.border.strong
                  }
                ]}
              >
                <Text style={[styles.fieldMicroLabel, { color: theme.text.brandAccent }]}>
                  FULL NAME
                </Text>
                <TextInput
                  ref={nameInputRef}
                  value={fullName}
                  onChangeText={setFullName}
                  onFocus={() => setFieldFocused(true)}
                  onBlur={() => setFieldFocused(false)}
                  autoFocus
                  placeholder={intendedRole === "DRIVER" ? "Chinedu Okafor" : "Adaeze Bello"}
                  placeholderTextColor={theme.text.muted}
                  style={[styles.unifiedInputFull, { color: theme.text.primary }]}
                />
              </Pressable>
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
          </RyvvFadeSlide>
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
    paddingTop: 50,
    paddingBottom: 28,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center"
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  stepMeter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  stepBar: {
    height: 4,
    borderRadius: 2
  },
  stage: {
    flex: 1,
    justifyContent: "space-between",
    gap: 24
  },
  mainContent: { gap: 16 },
  headingBlock: { gap: 6 },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4
  },
  title: {
    fontSize: 29,
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: 35
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 21
  },
  unifiedField: {
    borderRadius: 20,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 13,
    gap: 6,
    marginTop: 4
  },
  fieldMicroLabel: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1
  },
  unifiedPhoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  prefixChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1
  },
  prefixIso: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6
  },
  prefixDial: {
    fontSize: 15,
    fontWeight: "800"
  },
  verticalSep: {
    width: 1,
    height: 22
  },
  unifiedInputFull: {
    width: "100%",
    minHeight: 36,
    fontSize: 18,
    fontWeight: "700",
    paddingVertical: 4
  },
  unifiedInputText: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    fontSize: 18,
    fontWeight: "700",
    paddingVertical: 4
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 4
  },
  hairline: { flex: 1, height: 1 },
  orText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1.1 },
  altStack: { gap: 10 },
  altCard: {
    minHeight: 62,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  altCardTitle: { fontSize: 14.5, fontWeight: "700" },
  altCardSub: { fontSize: 12, marginTop: 1 },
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
    height: 58,
    borderRadius: 16,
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
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  infoBoxText: { fontSize: 12.5, fontWeight: "500", lineHeight: 18 },
  bottomDock: { gap: 12, paddingTop: 12 },
  legalText: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: 8
  }
});
