import { useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  FileText,
  Globe,
  LogOut,
  Moon,
  Phone,
  Radio,
  Route,
  Smartphone,
  Trash2
} from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  useRyvvAuth,
  useRyvvTheme,
  type ThemePreference
} from "@ryvv/mobile-core";

export default function RiderAppSettingsScreen() {
  const { theme, preference, setPreference } = useRyvvTheme();
  const { signOut, deleteAccount } = useRyvvAuth();
  const router = useRouter();

  const [shareLiveLoc, setShareLiveLoc] = useState(true);
  const [inAppCalls, setInAppCalls] = useState(true);

  const cycleAppearance = () => {
    const order: ThemePreference[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(preference) + 1) % order.length] ?? "system";
    setPreference(next);
  };

  const appearanceLabel =
    preference === "system"
      ? "System default"
      : preference === "light"
        ? "Velocity Daylight (Light)"
        : "Midnight Runway (Dark)";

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
          <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
            <ArrowLeft size={22} color={theme.text.primary} />
          </Pressable>
        </View>

        <Text style={[styles.title, { color: theme.text.primary }]}>App settings</Text>

        {/* Primary Preferences */}
        <View style={[styles.groupCard, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
          <Pressable onPress={cycleAppearance} style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
            <Moon size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Appearance</Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>{appearanceLabel}</Text>
            </View>
          </Pressable>

          <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
            <Route size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Distance units</Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>Kilometres</Text>
            </View>
          </View>

          <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
            <Globe size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>Language</Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>English (Nigeria)</Text>
            </View>
          </View>

          <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
            <Radio size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>
                Show location to your driver
              </Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                {shareLiveLoc ? "On during pickup" : "Off"}
              </Text>
            </View>
            <Switch
              value={shareLiveLoc}
              onValueChange={setShareLiveLoc}
              trackColor={{ false: theme.border.strong, true: theme.brand.primary }}
            />
          </View>

          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <Phone size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>In-app calls</Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>
                {inAppCalls ? "Enabled" : "Disabled"}
              </Text>
            </View>
            <Switch
              value={inAppCalls}
              onValueChange={setInAppCalls}
              trackColor={{ false: theme.border.strong, true: theme.brand.primary }}
            />
          </View>
        </View>

        {/* Legal & Version */}
        <View style={[styles.groupCard, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
          <View style={[styles.row, { borderBottomColor: theme.border.subtle }]}>
            <FileText size={20} color={theme.text.secondary} />
            <Text style={[styles.rowTitle, { color: theme.text.primary, flex: 1 }]}>
              Legal documents
            </Text>
          </View>

          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <Smartphone size={20} color={theme.text.secondary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.text.primary }]}>App version</Text>
              <Text style={[styles.rowSub, { color: theme.text.muted }]}>1.0.0</Text>
            </View>
          </View>
        </View>

        {/* Session & Account Deletion */}
        <View style={[styles.groupCard, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
          <Pressable
            onPress={() => void handleSignOut()}
            style={[styles.row, { borderBottomColor: theme.border.subtle }]}
          >
            <LogOut size={20} color={theme.text.secondary} />
            <Text style={[styles.rowTitle, { color: theme.text.primary, flex: 1 }]}>Sign out</Text>
          </Pressable>

          <Pressable onPress={handleDelete} style={[styles.row, { borderBottomWidth: 0 }]}>
            <Trash2 size={20} color={theme.semantic.dangerText} />
            <Text style={[styles.rowTitle, { color: theme.semantic.dangerText, flex: 1 }]}>
              Delete account
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 14,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  nav: { height: 46, justifyContent: "center" },
  backBtn: { width: 44, height: 44, justifyContent: "center" },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.6, marginBottom: 4 },
  groupCard: {
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 16
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 15,
    borderBottomWidth: 1
  },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  rowSub: { fontSize: 13, marginTop: 2 }
});
