import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft, MessageSquare, PhoneCall, Users, X } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  AccidentGuideBadge,
  DriverVerifyBadge,
  LiveShareBadge,
  PrivacyPinBadge,
  RyvvButton,
  SafetyShieldBadge,
  useRyvvTheme
} from "@ryvv/mobile-core";

export default function RiderSafetyHubScreen() {
  const { theme } = useRyvvTheme();
  const router = useRouter();
  const [contactsModal, setContactsModal] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [savedContact, setSavedContact] = useState<{ name: string; phone: string } | null>(null);

  const protectionTiles = [
    {
      title: "Proactive safety support",
      Badge: SafetyShieldBadge
    },
    {
      title: "Drivers verification",
      Badge: DriverVerifyBadge
    },
    {
      title: "4-digit pickup PIN",
      Badge: PrivacyPinBadge
    },
    {
      title: "Live trip sharing",
      Badge: LiveShareBadge
    },
    {
      title: "Accidents: Steps to take",
      Badge: AccidentGuideBadge
    }
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top Bar */}
        <View style={styles.nav}>
          <Pressable
            onPress={() => router.back()}
            accessibilityLabel="Back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={theme.text.primary} />
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text.primary }]}>Safety</Text>
          <View style={styles.backBtn} />
        </View>

        {/* Top 2 Quick Action Tiles (matching Screenshot 3) */}
        <View style={styles.topActions}>
          <Pressable
            onPress={() => router.push("/support")}
            style={[
              styles.topTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <MessageSquare size={22} color={theme.text.primary} />
            <Text style={[styles.topTileText, { color: theme.text.primary }]}>Support</Text>
          </Pressable>

          <Pressable
            onPress={() => setContactsModal(true)}
            style={[
              styles.topTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <Users size={22} color={theme.text.primary} />
            <Text style={[styles.topTileText, { color: theme.text.primary }]}>
              Emergency contacts
            </Text>
          </Pressable>
        </View>

        {/* Prominent Call 112 Action */}
        <Pressable
          onPress={() => void Linking.openURL("tel:112")}
          style={styles.callEmergencyBtn}
        >
          <PhoneCall size={20} color="#071430" />
          <Text style={styles.callEmergencyText}>Call 112</Text>
        </Pressable>

        {savedContact ? (
          <View
            style={[
              styles.savedBox,
              { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
            ]}
          >
            <Text style={[styles.savedTitle, { color: theme.text.primary }]}>
              Trusted contact: {savedContact.name}
            </Text>
            <Text style={[styles.savedPhone, { color: theme.text.secondary }]}>
              {savedContact.phone}
            </Text>
          </View>
        ) : null}

        {/* "How you're protected" 2-Column Editorial Grid */}
        <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
          How you&apos;re protected
        </Text>

        <View style={styles.grid}>
          {protectionTiles.map(({ title, Badge }) => (
            <View
              key={title}
              style={[
                styles.gridCard,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <Text style={[styles.gridTitle, { color: theme.text.primary }]}>{title}</Text>
              <View style={styles.badgeCorner}>
                <Badge size={62} />
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Emergency Contact Modal */}
      <Modal
        visible={contactsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setContactsModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { backgroundColor: theme.bg.canvas }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
                Trusted Emergency Contact
              </Text>
              <Pressable onPress={() => setContactsModal(false)}>
                <X size={20} color={theme.text.primary} />
              </Pressable>
            </View>
            <TextInput
              value={contactName}
              onChangeText={setContactName}
              placeholder="Contact full name"
              placeholderTextColor={theme.text.muted}
              style={[
                styles.input,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.strong, color: theme.text.primary }
              ]}
            />
            <TextInput
              value={contactPhone}
              onChangeText={setContactPhone}
              keyboardType="phone-pad"
              placeholder="+234 800 000 0000"
              placeholderTextColor={theme.text.muted}
              style={[
                styles.input,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.strong, color: theme.text.primary }
              ]}
            />
            <RyvvButton
              label="Save trusted contact"
              disabled={!contactName.trim() || !contactPhone.trim()}
              onPress={() => {
                setSavedContact({ name: contactName.trim(), phone: contactPhone.trim() });
                setContactsModal(false);
              }}
            />
          </View>
        </View>
      </Modal>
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
  topActions: { flexDirection: "row", gap: 12 },
  topTile: {
    flex: 1,
    minHeight: 102,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 14
  },
  topTileText: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  callEmergencyBtn: {
    minHeight: 56,
    borderRadius: RYVV_RADII.card,
    backgroundColor: "#FF6B70",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10
  },
  callEmergencyText: { fontSize: 17, fontWeight: "800", color: "#071430" },
  savedBox: {
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 13
  },
  savedTitle: { fontSize: 14, fontWeight: "800" },
  savedPhone: { fontSize: 13, marginTop: 2 },
  sectionTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  gridCard: {
    width: "47.8%",
    minHeight: 136,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 14,
    justifyContent: "space-between"
  },
  gridTitle: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  badgeCorner: { alignItems: "flex-end", marginTop: 6 },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(4,8,20,0.6)",
    justifyContent: "flex-end"
  },
  modalCard: {
    borderTopLeftRadius: RYVV_RADII.container,
    borderTopRightRadius: RYVV_RADII.container,
    padding: 22,
    gap: 12
  },
  modalHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  input: {
    minHeight: 50,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600"
  }
});
