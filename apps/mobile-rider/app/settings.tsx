import { useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  ChevronRight,
  FileText,
  Globe,
  LogOut,
  Phone,
  Radio,
  Route,
  Smartphone,
  Trash2
} from "lucide-react-native";
import {
  RyvvIconBadge,
  RyvvSlidingPillTrack,
  RyvvThemeIcon,
  useRyvvAuth,
  useRyvvTheme,
  type ThemePreference
} from "@ryvv/mobile-core";

const APPEARANCE_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Daylight" },
  { id: "dark", label: "Midnight" }
];

export default function RiderAppSettingsScreen() {
  const { theme, preference, setPreference } = useRyvvTheme();
  const { signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();

  const [shareLiveLoc, setShareLiveLoc] = useState(true);
  const [inAppCalls, setInAppCalls] = useState(true);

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
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.nav}>
          <Pressable
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
            accessibilityLabel="Back"
          >
            <ArrowLeft size={19} color={theme.text.primary} />
          </Pressable>
        </View>

        <View style={styles.headerBlock}>
          <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>PREFERENCES</Text>
          <Text style={[styles.title, { color: theme.text.primary }]}>App settings</Text>
        </View>

        {/* Appearance Card with Interactive 3-Segment Picker */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>EXPERIENCE</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={[styles.appearanceBlock, { borderBottomColor: theme.border.subtle }]}>
              <View style={styles.rowHeader}>
                <RyvvIconBadge tone="brand">
                  <RyvvThemeIcon size={19} color={theme.text.brandAccent} />
                </RyvvIconBadge>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Appearance</Text>
                  <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                    Matches your phone by default
                  </Text>
                </View>
              </View>

              <RyvvSlidingPillTrack
                count={APPEARANCE_OPTIONS.length}
                activeIndex={Math.max(
                  0,
                  APPEARANCE_OPTIONS.findIndex((o) => o.id === preference)
                )}
                pillBackground={theme.bg.subtleTint}
                pillBorderColor={theme.border.brand}
                padding={4}
                borderRadius={11}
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

            <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
              <RyvvIconBadge tone="neutral">
                <Route size={18} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Distance units</Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>Kilometres (km)</Text>
              </View>
            </View>

            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <RyvvIconBadge tone="neutral">
                <Globe size={18} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Region &amp; Language</Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>English · Lagos, Nigeria</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Trip Privacy Controls */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>TRIP PRIVACY</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
              <RyvvIconBadge tone="brand">
                <Radio size={18} color={theme.text.brandAccent} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                  Live pickup location
                </Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                  {shareLiveLoc ? "Shared with assigned driver at pickup" : "Hidden"}
                </Text>
              </View>
              <Switch
                value={shareLiveLoc}
                onValueChange={setShareLiveLoc}
                trackColor={{ false: theme.border.strong, true: theme.brand.primary }}
              />
            </View>

            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <RyvvIconBadge tone="brand">
                <Phone size={18} color={theme.text.brandAccent} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>In-app voice calls</Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                  {inAppCalls ? "Call drivers without sharing personal number" : "Disabled"}
                </Text>
              </View>
              <Switch
                value={inAppCalls}
                onValueChange={setInAppCalls}
                trackColor={{ false: theme.border.strong, true: theme.brand.primary }}
              />
            </View>
          </View>
        </View>

        {/* About & Legal */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>ABOUT RYVV</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
              <RyvvIconBadge tone="neutral">
                <FileText size={18} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Legal &amp; privacy</Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                  RYVV Technologies Limited
                </Text>
              </View>
              <ChevronRight size={17} color={theme.text.muted} />
            </View>

            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <RyvvIconBadge tone="neutral">
                <Smartphone size={18} color={theme.text.secondary} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text.primary }]}>App version</Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>RYVV v1.0.0 · Lagos Build</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Session & Danger Zone */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: theme.text.muted }]}>ACCOUNT</Text>
          <View
            style={[
              styles.groupCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Pressable
              onPress={() => void handleSignOut()}
              style={[styles.row, { borderBottomColor: theme.border.subtle }]}
            >
              <RyvvIconBadge tone="neutral">
                <LogOut size={18} color={theme.text.secondary} />
              </RyvvIconBadge>
              <Text style={[styles.rowTitle, { color: theme.text.primary, flex: 1 }]}>Sign out</Text>
              <ChevronRight size={17} color={theme.text.muted} />
            </Pressable>

            <Pressable onPress={handleDelete} style={[styles.row, { borderBottomWidth: 0 }]}>
              <RyvvIconBadge tone="danger">
                <Trash2 size={18} color={theme.semantic.dangerText} />
              </RyvvIconBadge>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.semantic.dangerText }]}>
                  Delete account
                </Text>
                <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                  Permanently deactivate profile &amp; sessions
                </Text>
              </View>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 34,
    gap: 18,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  nav: { height: 46, justifyContent: "center" },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  headerBlock: { gap: 4 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.3 },
  title: { fontSize: 29, fontWeight: "800", letterSpacing: -0.7 },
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
  appearanceBlock: {
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: 1
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13
  },
  segmentedTrack: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    borderWidth: 1
  },
  segmentBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  segmentLabel: { fontSize: 12.5, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingVertical: 13,
    borderBottomWidth: 1
  },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  rowSub: { fontSize: 12, marginTop: 1.5 }
});
