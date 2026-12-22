import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft, Briefcase, Home, MapPin } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { getPrefItem, RyvvButton, setPrefItem, useRyvvTheme } from "@ryvv/mobile-core";

const SAVED_PLACES_KEY = "ryvv_saved_places_v1";

export default function RiderSavedPlacesScreen() {
  const { theme } = useRyvvTheme();
  const router = useRouter();
  const [homeAddr, setHomeAddr] = useState("Lekki Phase 1, Lagos");
  const [workAddr, setWorkAddr] = useState("Victoria Island, Lagos");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    void getPrefItem(SAVED_PLACES_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { home?: string; work?: string };
        if (parsed.home) setHomeAddr(parsed.home);
        if (parsed.work) setWorkAddr(parsed.work);
      } catch {
        // ignore
      }
    });
  }, []);

  const handleSave = async () => {
    await setPrefItem(SAVED_PLACES_KEY, JSON.stringify({ home: homeAddr.trim(), work: workAddr.trim() }));
    setSavedMsg("Saved places updated.");
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
            <ArrowLeft size={22} color={theme.text.primary} />
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text.primary }]}>Saved places</Text>
          <View style={styles.backBtn} />
        </View>

        <View style={[styles.fieldCard, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
          <View style={styles.labelRow}>
            <Home size={18} color={theme.brand.primary} />
            <Text style={[styles.label, { color: theme.text.primary }]}>Home</Text>
          </View>
          <TextInput
            value={homeAddr}
            onChangeText={setHomeAddr}
            placeholder="Enter home address"
            placeholderTextColor={theme.text.muted}
            style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
          />
        </View>

        <View style={[styles.fieldCard, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
          <View style={styles.labelRow}>
            <Briefcase size={18} color={theme.brand.primary} />
            <Text style={[styles.label, { color: theme.text.primary }]}>Work</Text>
          </View>
          <TextInput
            value={workAddr}
            onChangeText={setWorkAddr}
            placeholder="Enter work address"
            placeholderTextColor={theme.text.muted}
            style={[styles.input, { backgroundColor: theme.bg.canvas, borderColor: theme.border.strong, color: theme.text.primary }]}
          />
        </View>

        {savedMsg ? (
          <View style={styles.msgRow}>
            <MapPin size={15} color={theme.semantic.successText} />
            <Text style={[styles.msgText, { color: theme.semantic.successText }]}>{savedMsg}</Text>
          </View>
        ) : null}

        <RyvvButton label="Save places" onPress={() => void handleSave()} />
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
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 52
  },
  backBtn: { width: 44, height: 44, justifyContent: "center" },
  navTitle: { fontSize: 18, fontWeight: "800" },
  fieldCard: {
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 16,
    gap: 10
  },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontSize: 15, fontWeight: "800" },
  input: {
    minHeight: 48,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600"
  },
  msgRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  msgText: { fontSize: 13, fontWeight: "700" }
});
