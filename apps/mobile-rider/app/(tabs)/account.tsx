import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  Bookmark,
  Car,
  ChevronRight,
  CreditCard,
  HelpCircle,
  Settings,
  ShieldCheck,
  User
} from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvAuth, useRyvvTheme } from "@ryvv/mobile-core";

export default function RiderAccountHubScreen() {
  const { theme, isDark } = useRyvvTheme();
  const { session } = useRyvvAuth();
  const router = useRouter();

  const fullName = session?.user.fullName?.trim() || "RYVV Member";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const menuRows = [
    { label: "Profile", Icon: User, href: "/profile-edit" as const },
    { label: "Payment & Wallet", Icon: CreditCard, href: "/wallet" as const },
    { label: "Support", Icon: HelpCircle, href: "/support" as const },
    { label: "Safety", Icon: ShieldCheck, href: "/safety" as const },
    { label: "Saved places", Icon: Bookmark, href: "/saved-places" as const },
    { label: "Settings", Icon: Settings, href: "/settings" as const }
  ];

  const handleOpenDriverApp = () => {
    void Linking.openURL("ryvv-driver://").catch(() => {
      void Linking.openURL("https://ryvv.net/#drive").catch(() => undefined);
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.eyebrow, { color: theme.text.muted }]}>Account</Text>

        {/* Name + Avatar Circle */}
        <View style={styles.identityRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: theme.text.primary }]} numberOfLines={1}>
              {fullName}
            </Text>
            <Text style={[styles.contact, { color: theme.text.muted }]} numberOfLines={1}>
              {session?.user.phoneE164 ?? session?.user.email ?? "Verified RYVV Rider"}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/profile-edit")}
            style={[
              styles.avatarCircle,
              { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
            ]}
          >
            <Text style={[styles.avatarText, { color: theme.brand.primary }]}>
              {initials || "R"}
            </Text>
          </Pressable>
        </View>

        {/* Calm Trust Banner (matching Screenshot 10 in RYVV Electric Blue) */}
        <Pressable
          onPress={() => router.push("/safety")}
          style={[
            styles.trustBanner,
            {
              backgroundColor: isDark ? "rgba(11, 79, 217, 0.16)" : "#EEF4FF",
              borderColor: theme.border.brand
            }
          ]}
        >
          <View style={[styles.trustShield, { backgroundColor: theme.brand.primary }]}>
            <ShieldCheck size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.trustTitle, { color: theme.text.primary }]}>
              Enjoy smoother and safer rides
            </Text>
            <Text style={[styles.trustLink, { color: theme.text.brandAccent }]}>
              Explore RYVV Safety Protection
            </Text>
          </View>
        </Pressable>

        {/* Clean Hairline-Separated Menu List */}
        <View style={styles.menuGroup}>
          {menuRows.map(({ label, Icon, href }, idx) => (
            <Pressable
              key={label}
              onPress={() => router.push(href)}
              style={[
                styles.menuRow,
                idx < menuRows.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: theme.border.subtle
                }
              ]}
            >
              <Icon size={21} color={theme.text.secondary} />
              <Text style={[styles.menuLabel, { color: theme.text.primary }]}>{label}</Text>
              <ChevronRight size={18} color={theme.text.muted} />
            </Pressable>
          ))}
        </View>

        {/* Bolt/Uber-style Driver Partner Funnel (keeps Rider foreground-only for fast store review) */}
        <Pressable
          onPress={handleOpenDriverApp}
          style={[
            styles.driverCard,
            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
          ]}
        >
          <View style={[styles.driverIconBox, { backgroundColor: theme.bg.subtleTint }]}>
            <Car size={20} color={theme.brand.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.driverTitle, { color: theme.text.primary }]}>
              Drive &amp; earn with RYVV
            </Text>
            <Text style={[styles.driverSub, { color: theme.text.muted }]}>
              Switch to the dedicated RYVV Driver app for flexible earnings in Lagos &amp; Abuja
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
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 18,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  eyebrow: { fontSize: 15, fontWeight: "700" },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14
  },
  name: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  contact: { fontSize: 13, marginTop: 3 },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarText: { fontSize: 19, fontWeight: "800" },
  trustBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 15
  },
  trustShield: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center"
  },
  trustTitle: { fontSize: 15, fontWeight: "800" },
  trustLink: { fontSize: 14, fontWeight: "700", marginTop: 2 },
  menuGroup: { marginTop: 2 },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 56,
    paddingVertical: 14
  },
  menuLabel: { flex: 1, fontSize: 16, fontWeight: "600" },
  driverCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 15,
    marginTop: 4
  },
  driverIconBox: {
    width: 42,
    height: 42,
    borderRadius: RYVV_RADII.input,
    alignItems: "center",
    justifyContent: "center"
  },
  driverTitle: { fontSize: 15, fontWeight: "800" },
  driverSub: { fontSize: 12, lineHeight: 17, marginTop: 2 }
});
