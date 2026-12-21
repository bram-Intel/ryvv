import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LogOut, Moon, PhoneCall, Sun, Trash2 } from "lucide-react-native";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  useRyvvAuth,
  useRyvvTheme
} from "@ryvv/mobile-core";

export default function RiderProfileScreen() {
  const { theme, isDark, toggleMode } = useRyvvTheme();
  const { session, signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const handleSignOut = async () => {
    setBusy(true);
    await signOut();
    router.replace("/onboarding");
  };

  const handleDeleteAccount = () => {
    const runDelete = async () => {
      setBusy(true);
      try {
        await deleteAccount();
        router.replace("/onboarding");
      } finally {
        setBusy(false);
      }
    };

    if (Platform.OS === "web") {
      void runDelete();
      return;
    }

    Alert.alert(
      "Delete Your RYVV Account?",
      "This permanently disables your account and revokes all active sessions. Financial trip audit logs are retained per Nigerian law.",
      [
        { text: "Keep Account", style: "cancel" },
        { text: "Delete Account", style: "destructive", onPress: () => void runDelete() }
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text.primary }]}>Profile & Safety</Text>

        <RyvvCard elevated style={styles.identityCard}>
          <RyvvBadge label={session?.user.role ?? "RIDER"} tone="brand" />
          <Text style={[styles.name, { color: theme.text.primary }]}>
            {session?.user.fullName ?? "RYVV Rider"}
          </Text>
          <Text style={[styles.contact, { color: theme.text.muted }]}>
            {session?.user.phoneE164 ?? session?.user.email ?? "Verified Member"}
          </Text>
        </RyvvCard>

        <RyvvCard style={styles.sectionCard}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>Appearance</Text>
          <Text style={[styles.sectionSub, { color: theme.text.muted }]}>
            Currently using {isDark ? "Midnight Runway (Dark)" : "Velocity Daylight (Light)"}.
          </Text>
          <RyvvButton
            label={isDark ? "Switch to Velocity Daylight" : "Switch to Midnight Runway"}
            variant="secondary"
            onPress={toggleMode}
            leftIcon={
              isDark ? (
                <Sun size={16} color={theme.text.primary} />
              ) : (
                <Moon size={16} color={theme.text.primary} />
              )
            }
          />
        </RyvvCard>

        <RyvvCard style={styles.sectionCard}>
          <View style={styles.rowIcon}>
            <PhoneCall size={16} color={theme.brand.primary} />
            <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
              Nigeria Safety & Emergency Lines
            </Text>
          </View>
          <Text style={[styles.sectionSub, { color: theme.text.secondary }]}>
            Lagos Emergency: 767 / 112 · Abuja FCT Emergency: 112 · RYVV Safety Desk: safety@ryvv.net
          </Text>
        </RyvvCard>

        <View style={styles.actions}>
          <RyvvButton
            label="Sign Out"
            variant="secondary"
            loading={busy}
            onPress={() => void handleSignOut()}
            leftIcon={<LogOut size={16} color={theme.text.primary} />}
          />

          <RyvvButton
            label="Delete Account"
            variant="danger"
            disabled={busy}
            onPress={handleDeleteAccount}
            leftIcon={<Trash2 size={16} color={theme.text.onBrand} />}
          />
        </View>

        <Text style={[styles.versionNote, { color: theme.text.muted }]}>
          {RYVV_BRAND.name} Rider · {RYVV_BRAND.tagline}
        </Text>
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
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  identityCard: { borderRadius: RYVV_RADII.container, gap: 6 },
  name: { fontSize: 20, fontWeight: "800", marginTop: 4 },
  contact: { fontSize: 13, fontWeight: "500" },
  sectionCard: { gap: 10 },
  rowIcon: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  sectionSub: { fontSize: 13, lineHeight: 19 },
  actions: { gap: 10, marginTop: 6 },
  versionNote: { textAlign: "center", fontSize: 11, marginTop: 8 }
});
