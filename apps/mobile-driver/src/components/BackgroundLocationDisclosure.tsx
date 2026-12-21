import { Modal, StyleSheet, Text, View } from "react-native";
import { MapPin, ShieldCheck } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { RyvvButton, RyvvCard, useRyvvTheme } from "@ryvv/mobile-core";

/**
 * Mandatory Google Play & Apple App Store prominent in-app background location disclosure.
 * Shown before requesting ACCESS_BACKGROUND_LOCATION / Always Location permission.
 */
export function BackgroundLocationDisclosure({
  visible,
  onAgree,
  onDecline
}: {
  visible: boolean;
  onAgree: () => void;
  onDecline: () => void;
}) {
  const { theme } = useRyvvTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={styles.backdrop}>
        <RyvvCard elevated brandBorder style={styles.dialog}>
          <View style={[styles.iconBox, { backgroundColor: theme.bg.subtleTint }]}>
            <MapPin size={24} color={theme.brand.primary} />
          </View>

          <Text style={[styles.title, { color: theme.text.primary }]}>
            Background Location While Online
          </Text>
          <Text style={[styles.body, { color: theme.text.secondary }]}>
            RYVV Driver collects location data even when the app is closed or minimized — ONLY while
            you are toggled Online — to match you with nearby riders, calculate live ETAs, and keep
            trip safety tracking active while you navigate.
          </Text>

          <View style={styles.noteRow}>
            <ShieldCheck size={16} color={theme.semantic.successText} />
            <Text style={[styles.noteText, { color: theme.text.muted }]}>
              Location streaming stops immediately the moment you switch Offline.
            </Text>
          </View>

          <View style={styles.actions}>
            <RyvvButton label="Allow & Go Online" onPress={onAgree} />
            <RyvvButton label="Not Now" variant="ghost" onPress={onDecline} />
          </View>
        </RyvvCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.72)",
    justifyContent: "center",
    padding: 20
  },
  dialog: {
    borderRadius: RYVV_RADII.container,
    padding: 22,
    gap: 12,
    maxWidth: 440,
    width: "100%",
    alignSelf: "center"
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: RYVV_RADII.input,
    alignItems: "center",
    justifyContent: "center"
  },
  title: { fontSize: 19, fontWeight: "800" },
  body: { fontSize: 14, lineHeight: 20 },
  noteRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  noteText: { flex: 1, fontSize: 12, lineHeight: 17 },
  actions: { gap: 8, marginTop: 8 }
});
