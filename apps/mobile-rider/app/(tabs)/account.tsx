import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import {
  RyvvAccountIcon,
  RyvvCardWaveIcon,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvPinIcon,
  RyvvPressableScale,
  RyvvPulseBeacon,
  RyvvSettingsIcon,
  RyvvShieldIcon,
  RyvvSteeringIcon,
  RyvvSupportIcon,
  useRyvvAuth,
  useRyvvTheme
} from "@ryvv/mobile-core";

export default function RiderAccountHubScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { session } = useRyvvAuth();
  const router = useRouter();
  const [focusTick, setFocusTick] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setFocusTick((t) => t + 1);
    }, [])
  );

  const fullName = session?.user.fullName?.trim() || "RYVV Member";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const handleOpenDriverApp = () => {
    void Linking.openURL("ryvv-driver://").catch(() => {
      void Linking.openURL("https://ryvv.net/early-access?role=driver").catch(() => undefined);
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Hero Member Identity Card */}
        <RyvvFadeSlide triggerKey={focusTick} delay={40} distance={16}>
          <RyvvPressableScale
            scaleTo={0.985}
            onPress={() => router.push("/profile-edit")}
            style={[
              styles.identityCard,
              {
                backgroundColor: theme.bg.surface,
                borderColor: theme.border.subtle
              }
            ]}
          >
            <View
              style={[
                styles.avatarSquircle,
                {
                  backgroundColor: isDark ? "rgba(24, 160, 251, 0.16)" : theme.bg.subtleTint,
                  borderColor: theme.border.brand
                }
              ]}
            >
              <Text style={[styles.avatarText, { color: theme.text.brandAccent }]}>
                {initials || "R"}
              </Text>
            </View>

            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.name, { color: theme.text.primary }]} numberOfLines={1}>
                {fullName}
              </Text>
              <Text style={[styles.contact, { color: theme.text.muted }]} numberOfLines={1}>
                {session?.user.phoneE164 ?? session?.user.email ?? "Verified RYVV Rider"}
              </Text>
              <View style={styles.memberMetaRow}>
                <RyvvPulseBeacon color={theme.brand.velocitySky} size={6} ringScale={2.5} />
                <Text style={[styles.memberTag, { color: theme.text.brandAccent }]}>
                  Lagos Member · Edit profile
                </Text>
              </View>
            </View>

            <ChevronRight size={18} color={theme.text.muted} />
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Elevated Safety Protection Banner */}
        <RyvvFadeSlide triggerKey={focusTick} delay={110} distance={18}>
          <RyvvPressableScale
            scaleTo={0.985}
            onPress={() => router.push("/safety")}
            style={[
              styles.safetyCard,
              {
                backgroundColor: isDark ? "rgba(11, 79, 217, 0.15)" : theme.bg.subtleTint,
                borderColor: theme.border.brand
              }
            ]}
          >
            <RyvvIconBadge tone="brand" size={44}>
              <RyvvShieldIcon size={22} color={theme.brand.velocitySky} />
            </RyvvIconBadge>
            <View style={{ flex: 1 }}>
              <Text style={[styles.safetyTitle, { color: theme.text.primary }]}>
                RYVV Safety Protection
              </Text>
              <Text style={[styles.safetySub, { color: theme.text.secondary }]}>
                4-digit pickup PINs, live route sharing &amp; emergency 112
              </Text>
            </View>
            <ChevronRight size={18} color={theme.text.brandAccent} />
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Group 1: Ride Essentials */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>RIDE ESSENTIALS</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Pressable
              onPress={() => router.push("/profile-edit")}
              style={[styles.menuRow, { borderBottomColor: theme.border.subtle }]}
            >
              <RyvvIconBadge tone="brand">
                <RyvvAccountIcon size={19} color={theme.text.brandAccent} filled />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>Profile</Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Name, contact &amp; account identity
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <Pressable
              onPress={() => router.push("/book")}
              style={[styles.menuRow, { borderBottomColor: theme.border.subtle }]}
            >
              <RyvvIconBadge tone="brand">
                <RyvvCardWaveIcon size={19} color={theme.text.brandAccent} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>
                  Payment methods
                </Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Cash · Paystack (Card / Bank Transfer)
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <Pressable
              onPress={() => router.push("/saved-places")}
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
            >
              <RyvvIconBadge tone="brand">
                <RyvvPinIcon size={19} color={theme.text.brandAccent} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>Saved places</Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Home, work &amp; frequent Lagos stops
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>
          </View>
        </View>

        {/* Group 2: Preferences & Help */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>PREFERENCES &amp; HELP</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Pressable
              onPress={() => router.push("/safety")}
              style={[styles.menuRow, { borderBottomColor: theme.border.subtle }]}
            >
              <RyvvIconBadge tone="brand">
                <RyvvShieldIcon size={19} color={theme.brand.velocitySky} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>
                  Safety &amp; Emergency
                </Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Trusted contacts, Call 112 &amp; protection center
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <Pressable
              onPress={() => router.push("/settings")}
              style={[styles.menuRow, { borderBottomColor: theme.border.subtle }]}
            >
              <RyvvIconBadge tone="neutral">
                <RyvvSettingsIcon size={19} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>App settings</Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Theme, trip privacy &amp; account controls
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <Pressable
              onPress={() => router.push("/support")}
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
            >
              <RyvvIconBadge tone="neutral">
                <RyvvSupportIcon size={19} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuLabel, { color: theme.text.primary }]}>Support</Text>
                <Text style={[styles.menuHint, { color: theme.text.muted }]}>
                  Trip help, lost items &amp; contact RYVV
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>
          </View>
        </View>

        {/* Driver Partner Funnel Card */}
        <Pressable
          onPress={handleOpenDriverApp}
          style={[
            styles.driverCard,
            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
          ]}
        >
          <RyvvIconBadge tone="brand" size={44}>
            <RyvvSteeringIcon size={21} color={theme.brand.velocitySky} />
          </RyvvIconBadge>
          <View style={{ flex: 1 }}>
            <Text style={[styles.driverTitle, { color: theme.text.primary }]}>
              Drive &amp; earn with RYVV
            </Text>
            <Text style={[styles.driverSub, { color: theme.text.muted }]}>
              Switch to RYVV Driver for transparent earnings in Lagos
            </Text>
          </View>
          <ChevronRight size={18} color={theme.text.muted} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 18,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  identityCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 22,
    borderWidth: 1,
    padding: 16
  },
  avatarSquircle: {
    width: 58,
    height: 58,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarText: { fontSize: 21, fontWeight: "800" },
  name: { fontSize: 21, fontWeight: "800", letterSpacing: -0.4 },
  contact: { fontSize: 13, marginTop: 2 },
  memberMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  memberTag: { fontSize: 11.5, fontWeight: "700" },
  safetyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14
  },
  safetyTitle: { fontSize: 15, fontWeight: "800" },
  safetySub: { fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  sectionBlock: { gap: 8 },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    paddingHorizontal: 4
  },
  groupCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingVertical: 13,
    borderBottomWidth: 1
  },
  menuLabel: { fontSize: 15, fontWeight: "700" },
  menuHint: { fontSize: 12, marginTop: 1.5 },
  driverCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14
  },
  driverTitle: { fontSize: 15, fontWeight: "800" },
  driverSub: { fontSize: 12, lineHeight: 17, marginTop: 2 }
});
