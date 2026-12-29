import { useEffect, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft, Trash2, X } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  AccidentGuideBadge,
  DriverVerifyBadge,
  LiveShareBadge,
  loadEmergencyContacts,
  PrivacyPinBadge,
  RyvvButton,
  RyvvEmergencyContactsIcon,
  RyvvFadeSlide,
  RyvvIconBadge,
  RyvvPressableScale,
  RyvvSosBeaconIcon,
  RyvvSupportIcon,
  SafetyShieldBadge,
  saveEmergencyContacts,
  useRyvvTheme,
  type RyvvEmergencyContact
} from "@ryvv/mobile-core";

export default function RiderSafetyHubScreen() {
  const { theme, isDark } = useRyvvTheme();
  const router = useRouter();
  const [contactsModal, setContactsModal] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contacts, setContacts] = useState<RyvvEmergencyContact[]>([]);

  useEffect(() => {
    void loadEmergencyContacts().then(setContacts);
  }, []);

  const handleSaveContact = async () => {
    if (!contactName.trim() || !contactPhone.trim()) return;
    const next: RyvvEmergencyContact[] = [
      {
        id: `${Date.now()}`,
        name: contactName.trim(),
        phone: contactPhone.trim()
      },
      ...contacts
    ].slice(0, 5);
    setContacts(next);
    await saveEmergencyContacts(next);
    setContactName("");
    setContactPhone("");
    setContactsModal(false);
  };

  const handleDeleteContact = async (id: string) => {
    const next = contacts.filter((c) => c.id !== id);
    setContacts(next);
    await saveEmergencyContacts(next);
  };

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
            style={[
              styles.backBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <ArrowLeft size={19} color={theme.text.primary} />
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text.primary }]}>Safety</Text>
          <View style={{ width: 42 }} />
        </View>

        {/* Top 2 Quick Action Tiles with Bespoke RYVV Duotone Badges */}
        <RyvvFadeSlide delay={90} distance={18} style={styles.topActions}>
          <RyvvPressableScale
            containerStyle={{ flex: 1 }}
            scaleTo={0.96}
            onPress={() => router.push("/support")}
            style={[
              styles.topTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <RyvvIconBadge tone="brand" size={46}>
              <RyvvSupportIcon size={23} color={theme.brand.velocitySky} />
            </RyvvIconBadge>
            <View style={{ alignItems: "center", gap: 2 }}>
              <Text style={[styles.topTileText, { color: theme.text.primary }]}>Support</Text>
              <Text style={[styles.topTileSub, { color: theme.text.muted }]}>
                Safety &amp; trip help
              </Text>
            </View>
          </RyvvPressableScale>

          <RyvvPressableScale
            containerStyle={{ flex: 1 }}
            scaleTo={0.96}
            onPress={() => setContactsModal(true)}
            style={[
              styles.topTile,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <RyvvIconBadge tone="success" size={46}>
              <RyvvEmergencyContactsIcon size={23} color={theme.semantic.successText} />
            </RyvvIconBadge>
            <View style={{ alignItems: "center", gap: 2 }}>
              <Text style={[styles.topTileText, { color: theme.text.primary }]}>
                Emergency contacts
              </Text>
              <Text style={[styles.topTileSub, { color: theme.text.muted }]}>
                {contacts.length > 0
                  ? `${contacts.length} contact${contacts.length === 1 ? "" : "s"} saved`
                  : "Add trusted family"}
              </Text>
            </View>
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {/* Profound Call 112 Emergency Action */}
        <RyvvFadeSlide delay={160} distance={18}>
          <RyvvPressableScale
            haptic="light"
            scaleTo={0.97}
            onPress={() => void Linking.openURL("tel:112")}
            style={[
              styles.callEmergencyBtn,
              {
                backgroundColor: isDark ? "#2A1219" : "#FEF2F2",
                borderColor: isDark ? "rgba(248, 113, 113, 0.48)" : "#FCA5A5"
              }
            ]}
          >
            <View style={styles.sosBeaconCircle}>
              <RyvvSosBeaconIcon size={21} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.callEmergencyText, { color: theme.semantic.dangerText }]}>
                Call 112 Emergency
              </Text>
              <Text style={[styles.callEmergencySub, { color: theme.text.muted }]}>
                Direct Nigeria emergency response hotline
              </Text>
            </View>
          </RyvvPressableScale>
        </RyvvFadeSlide>

        {contacts.length > 0 ? (
          <View style={{ gap: 8 }}>
            {contacts.map((c) => (
              <View
                key={c.id}
                style={[
                  styles.savedBox,
                  {
                    backgroundColor: theme.bg.subtleTint,
                    borderColor: theme.border.brand,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10
                  }
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.savedTitle, { color: theme.text.primary }]}>
                    Trusted contact: {c.name}
                  </Text>
                  <Text style={[styles.savedPhone, { color: theme.text.secondary }]}>
                    {c.phone}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void handleDeleteContact(c.id)}
                  hitSlop={8}
                  accessibilityLabel={`Remove ${c.name}`}
                >
                  <Trash2 size={17} color={theme.semantic.dangerText} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {/* "How you're protected" 2-Column Editorial Grid */}
        <RyvvFadeSlide delay={220} distance={16}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
            How you&apos;re protected
          </Text>
        </RyvvFadeSlide>

        <View style={styles.grid}>
          {protectionTiles.map(({ title, Badge }, idx) => (
            <RyvvFadeSlide
              key={title}
              delay={250 + idx * 55}
              distance={18}
              style={styles.gridItemWrap}
            >
              <View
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
            </RyvvFadeSlide>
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
              onPress={() => void handleSaveContact()}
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
    paddingTop: 10,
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
    height: 48
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  navTitle: { fontSize: 18, fontWeight: "800" },
  topActions: { flexDirection: "row", gap: 12 },
  topTile: {
    minHeight: 118,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 14
  },
  topTileText: { fontSize: 14, fontWeight: "800", textAlign: "center" },
  topTileSub: { fontSize: 11.5, fontWeight: "500", textAlign: "center" },
  callEmergencyBtn: {
    minHeight: 62,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  sosBeaconCircle: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: "#E11D48",
    alignItems: "center",
    justifyContent: "center"
  },
  callEmergencyText: { fontSize: 16, fontWeight: "800" },
  callEmergencySub: { fontSize: 12, marginTop: 1 },
  savedBox: {
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 13
  },
  savedTitle: { fontSize: 14, fontWeight: "800" },
  savedPhone: { fontSize: 13, marginTop: 2 },
  sectionTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  gridItemWrap: { width: "47.8%" },
  gridCard: {
    minHeight: 136,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    justifyContent: "space-between"
  },
  gridTitle: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  badgeCorner: { alignItems: "flex-end", marginTop: 6 },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.6)",
    justifyContent: "flex-end"
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 34,
    gap: 14
  },
  modalHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  input: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "600"
  }
});
