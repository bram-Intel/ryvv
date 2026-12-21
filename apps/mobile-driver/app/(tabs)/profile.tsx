import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LogOut, Moon, Sun, Trash2 } from "lucide-react-native";
import { RYVV_BRAND, RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  useRyvvAuth,
  useRyvvTheme
} from "@ryvv/mobile-core";
import { stopDriverBackgroundTracking } from "../../src/tasks/background-location";

export default function DriverProfileScreen() {
  const { theme, isDark, toggleMode } = useRyvvTheme();
  const { session, signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const handleSignOut = async () => {
    setBusy(true);
    await stopDriverBackgroundTracking();
    await signOut();
    router.replace("/auth");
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
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text.primary }]}>Driver Profile</Text>

        <RyvvCard elevated style={styles.identityCard}>
          <RyvvBadge label={session?.user.role ?? "DRIVER"} tone="brand" />
          <Text style={[styles.name, { color: theme.text.primary }]}>
            {session?.user.fullName ?? "RYVV Partner Driver"}
          </Text>
          <Text style={[styles.contact, { color: theme.text.muted }]}>
            {session?.user.phoneE164 ?? session?.user.email ?? "Verified Partner"}
          </Text>
        </RyvvCard>

        <RyvvCard style={styles.sectionCard}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
            Cockpit Display Mode
          </Text>
          <Text style={[styles.sectionSub, { color: theme.text.muted }]}>
            Midnight Runway Dark Mode is recommended for night driving in Lagos &amp; Abuja.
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

        <View style={styles.actions}>
          <RyvvButton
            label="Sign Out"
            variant="secondary"
            loading={busy}
            onPress={() => void handleSignOut()}
            leftIcon={<LogOut size={16} color={theme.text.primary} />}
          />

          <RyvvButton
            label="Delete Driver Account"
            variant="danger"
            disabled={busy}
            onPress={handleDeleteAccount}
            leftIcon={<Trash2 size={16} color={theme.text.onBrand} />}
          />
        </View>

        <Text style={[styles.versionNote, { color: theme.text.muted }]}>
          {RYVV_BRAND.name} Driver · {RYVV_BRAND.tagline}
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
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  identityCard: { borderRadius: RYVV_RADII.container, gap: 6 },
  name: { fontSize: 20, fontWeight: "800", marginTop: 4 },
  contact: { fontSize: 13, fontWeight: "500" },
  sectionCard: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  sectionSub: { fontSize: 13, lineHeight: 19 },
  actions: { gap: 10, marginTop: 6 },
  versionNote: { textAlign: "center", fontSize: 11, marginTop: 8 }
});
