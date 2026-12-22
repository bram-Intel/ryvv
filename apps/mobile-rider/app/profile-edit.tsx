import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvButton, useRyvvAuth, useRyvvTheme } from "@ryvv/mobile-core";

export default function RiderProfileEditScreen() {
  const { theme } = useRyvvTheme();
  const { session, api, updateUser } = useRyvvAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState(session?.user.fullName ?? "");
  const [email, setEmail] = useState(session?.user.email ?? "");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updateProfile({
        fullName: fullName.trim() || undefined,
        email: email.trim() || undefined
      });
      await updateUser({ fullName: updated.fullName, email: updated.email });
      setStatus({ kind: "ok", text: "Profile updated." });
    } catch (err) {
      setStatus({ kind: "err", text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.nav}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
            <ArrowLeft size={22} color={theme.text.primary} />
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text.primary }]}>Profile</Text>
          <View style={styles.backBtn} />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text.secondary }]}>Full name</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Your full name"
            placeholderTextColor={theme.text.muted}
            style={[
              styles.input,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.strong, color: theme.text.primary }
            ]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text.secondary }]}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@example.com"
            placeholderTextColor={theme.text.muted}
            style={[
              styles.input,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.strong, color: theme.text.primary }
            ]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text.secondary }]}>Verified phone</Text>
          <View style={[styles.readonlyBox, { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }]}>
            <Text style={[styles.readonlyText, { color: theme.text.muted }]}>
              {session?.user.phoneE164 ?? "Not linked"}
            </Text>
          </View>
        </View>

        {status ? (
          <Text
            style={[
              styles.statusText,
              {
                color:
                  status.kind === "err"
                    ? theme.semantic.dangerText
                    : theme.semantic.successText
              }
            ]}
          >
            {status.text}
          </Text>
        ) : null}

        <RyvvButton label="Save changes" loading={saving} onPress={() => void handleSave()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 16,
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
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: "700" },
  input: {
    minHeight: 52,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600"
  },
  readonlyBox: {
    minHeight: 52,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: "center"
  },
  readonlyText: { fontSize: 15, fontWeight: "600" },
  statusText: { fontSize: 13, fontWeight: "700" }
});
