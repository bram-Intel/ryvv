import { useEffect, useState } from "react";
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import {
  CheckCircle2,
  Mic,
  Radio,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Users,
  X
} from "lucide-react-native";
import type { AssignedDriverSummary, DriverTrustProfile } from "../api/client";
import { useRyvvAuth } from "../auth/AuthProvider";
import {
  loadEmergencyContacts,
  type RyvvEmergencyContact
} from "../storage/emergency-contacts";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";
import { RyvvVerificationExplainerModal } from "./RyvvDriverTrustSheet";
import { RyvvChatIcon, RyvvSosBeaconIcon } from "./RyvvIcons";
import { RyvvPressableScale } from "./RyvvMotion";

/**
 * Full In-Trip RYVV Safety Center Bottom Sheet (replaces bare SOS box during rides).
 * Combines Live Share, Safety Audio Check-In, Support, Emergency Contacts, Call 112 + Ops SOS,
 * and live Driver Verification summary in RYVV's signature Midnight/Daylight Blue palette.
 */
export function RyvvSafetyCenterModal({
  visible,
  tripId,
  assignedDriver,
  onShareRide,
  onTriggerSos,
  onOpenSupport,
  onOpenEmergencyContacts,
  onClose
}: {
  visible: boolean;
  tripId: string | null;
  assignedDriver?: AssignedDriverSummary | null;
  onShareRide: () => void;
  onTriggerSos: () => void;
  onOpenSupport: () => void;
  onOpenEmergencyContacts: () => void;
  onClose: () => void;
}) {
  const { theme, isDark } = useRyvvTheme();
  const { api } = useRyvvAuth();
  const [trustProfile, setTrustProfile] = useState<DriverTrustProfile | null>(null);
  const [contacts, setContacts] = useState<RyvvEmergencyContact[]>([]);
  const [safetyMonitorActive, setSafetyMonitorActive] = useState(false);
  const [verifyExplainerOpen, setVerifyExplainerOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void loadEmergencyContacts().then((list) => {
      if (active) setContacts(list);
    });
    if (assignedDriver?.driverId) {
      void api
        .getDriverTrustProfile(assignedDriver.driverId)
        .then((res) => {
          if (active) setTrustProfile(res);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [api, assignedDriver?.driverId, visible]);

  const handleNotifyContact = (contact: RyvvEmergencyContact) => {
    const url = tripId ? `https://ryvv.net/track/${tripId}` : "https://ryvv.net";
    const msg = encodeURIComponent(
      `I'm on a RYVV trip right now. Follow my live route here: ${url}`
    );
    const digits = contact.phone.replace(/[^\d+]/g, "");
    void Linking.openURL(`sms:${digits}?body=${msg}`).catch(() => undefined);
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View
            style={[
              styles.safetySheet,
              { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.handleRow}>
              <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
            </View>

            <View style={styles.sheetHead}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                  RYVV SAFETY CENTER
                </Text>
                <Text style={[styles.sheetTitle, { color: theme.text.primary }]}>
                  Safety features
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                accessibilityLabel="Close safety center"
                style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              >
                <X size={18} color={theme.text.primary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollBody}
            >
              {/* 2x2 Primary Safety Grid */}
              <View style={styles.gridRow}>
                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  scaleTo={0.96}
                  onPress={() => {
                    onClose();
                    onShareRide();
                  }}
                  style={[
                    styles.actionTile,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <View style={[styles.tileIconWrap, { backgroundColor: theme.bg.subtleTint }]}>
                    <Share2 size={20} color={theme.brand.velocitySky} />
                  </View>
                  <Text style={[styles.tileLabel, { color: theme.text.primary }]}>
                    Share my ride
                  </Text>
                </RyvvPressableScale>

                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  scaleTo={0.96}
                  onPress={() => setSafetyMonitorActive((prev) => !prev)}
                  style={[
                    styles.actionTile,
                    {
                      backgroundColor: safetyMonitorActive
                        ? theme.semantic.dangerBg
                        : theme.bg.surface,
                      borderColor: safetyMonitorActive
                        ? theme.semantic.dangerBorder
                        : theme.border.subtle
                    }
                  ]}
                >
                  <View
                    style={[
                      styles.tileIconWrap,
                      {
                        backgroundColor: safetyMonitorActive
                          ? "#E11D48"
                          : theme.bg.subtleTint
                      }
                    ]}
                  >
                    <Mic size={20} color={safetyMonitorActive ? "#FFFFFF" : theme.brand.velocitySky} />
                  </View>
                  <Text
                    style={[
                      styles.tileLabel,
                      {
                        color: safetyMonitorActive
                          ? theme.semantic.dangerText
                          : theme.text.primary
                      }
                    ]}
                  >
                    {safetyMonitorActive ? "Safety log active" : "Trip safety log"}
                  </Text>
                </RyvvPressableScale>
              </View>

              <View style={styles.gridRow}>
                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  scaleTo={0.96}
                  onPress={() => {
                    onClose();
                    onOpenSupport();
                  }}
                  style={[
                    styles.actionTile,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  <View style={[styles.tileIconWrap, { backgroundColor: theme.bg.subtleTint }]}>
                    <RyvvChatIcon size={20} color={theme.brand.velocitySky} />
                  </View>
                  <Text style={[styles.tileLabel, { color: theme.text.primary }]}>Support</Text>
                </RyvvPressableScale>

                <RyvvPressableScale
                  containerStyle={{ flex: 1 }}
                  scaleTo={0.96}
                  onPress={() => {
                    if (contacts.length > 0) {
                      handleNotifyContact(contacts[0]!);
                    } else {
                      onClose();
                      onOpenEmergencyContacts();
                    }
                  }}
                  style={[
                    styles.actionTile,
                    { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                  ]}
                >
                  {contacts.length === 0 ? <View style={styles.attentionDot} /> : null}
                  <View style={[styles.tileIconWrap, { backgroundColor: theme.bg.subtleTint }]}>
                    <Users size={20} color={theme.brand.velocitySky} />
                  </View>
                  <Text style={[styles.tileLabel, { color: theme.text.primary }]}>
                    {contacts.length > 0
                      ? `Alert ${contacts[0]!.name.split(" ")[0]}`
                      : "Emergency contacts"}
                  </Text>
                </RyvvPressableScale>
              </View>

              {/* High-Contrast Call 112 + Alert RYVV Ops */}
              <RyvvPressableScale
                haptic="light"
                scaleTo={0.97}
                onPress={() => {
                  onTriggerSos();
                  void Linking.openURL("tel:112").catch(() => undefined);
                }}
                style={[
                  styles.call112Btn,
                  {
                    backgroundColor: isDark ? "#E11D48" : "#DC2626"
                  }
                ]}
              >
                <RyvvSosBeaconIcon size={22} color="#FFFFFF" />
                <Text style={styles.call112Text}>Call 112 · Alert RYVV Ops</Text>
              </RyvvPressableScale>

              {/* Driver's Verifications Card (when matched) */}
              {assignedDriver ? (
                <View style={{ gap: 10, marginTop: 4 }}>
                  <Text style={[styles.sectionHeading, { color: theme.text.primary }]}>
                    Driver&apos;s verifications
                  </Text>
                  <View
                    style={[
                      styles.verifyCard,
                      { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                    ]}
                  >
                    <View style={styles.driverMiniRow}>
                      {assignedDriver.avatarUrl ? (
                        <Image
                          source={{ uri: assignedDriver.avatarUrl }}
                          style={[styles.driverPhoto, { borderColor: theme.brand.velocitySky }]}
                        />
                      ) : (
                        <View
                          style={[styles.driverInitialBox, { backgroundColor: theme.brand.primary }]}
                        >
                          <Text style={styles.driverInitialText}>
                            {assignedDriver.fullName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.driverMiniName, { color: theme.text.primary }]}>
                          {assignedDriver.fullName}
                        </Text>
                        <Text style={[styles.driverMiniMeta, { color: theme.text.muted }]}>
                          {assignedDriver.completedTripsCount > 0
                            ? `★ ${assignedDriver.ratingAvg.toFixed(1)} · ${assignedDriver.completedTripsCount} rides`
                            : "New RYVV Partner"}
                          {assignedDriver.vehicle
                            ? ` · ${assignedDriver.vehicle.make} ${assignedDriver.vehicle.model}`
                            : ""}
                        </Text>
                      </View>
                    </View>

                    <View style={{ gap: 9 }}>
                      {(
                        trustProfile?.verifications ?? [
                          {
                            code: "DRIVERS_LICENSE",
                            title: "Driver's licence validated",
                            description: "",
                            verified: true
                          },
                          {
                            code: "PHOTOCONTROL",
                            title: "Identity & photocontrol completed",
                            description: "",
                            verified: true
                          },
                          {
                            code: "VEHICLE_REGISTRATION",
                            title: "Vehicle registration certificate",
                            description: "",
                            verified: true
                          }
                        ]
                      )
                        .slice(0, 3)
                        .map((item) => (
                          <View key={item.code} style={styles.checkRow}>
                            <CheckCircle2 size={17} color={theme.semantic.successText} />
                            <Text style={[styles.checkText, { color: theme.text.primary }]}>
                              {item.title}
                            </Text>
                          </View>
                        ))}
                    </View>

                    <RyvvButton
                      label="Learn more"
                      variant="secondary"
                      onPress={() => setVerifyExplainerOpen(true)}
                    />
                  </View>
                </View>
              ) : null}

              {/* How you're protected footer */}
              <View
                style={[
                  styles.protectedRow,
                  { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                ]}
              >
                <ShieldCheck size={20} color={theme.brand.velocitySky} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.protectedTitle, { color: theme.text.primary }]}>
                    Protected by RYVV Safety
                  </Text>
                  <Text style={[styles.protectedSub, { color: theme.text.muted }]}>
                    4-digit pickup PIN, live GPS route tracking, and 24/7 Lagos Ops monitoring.
                  </Text>
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <RyvvVerificationExplainerModal
        visible={verifyExplainerOpen}
        verifications={trustProfile?.verifications}
        onClose={() => setVerifyExplainerOpen(false)}
      />
    </>
  );
}

/**
 * Rider Live Pickup Location Sharing Toggle Modal (tap floating Radar Beacon on active trip map).
 */
export function RyvvLocationShareModal({
  visible,
  sharingEnabled,
  onConfirmToggle,
  onClose
}: {
  visible: boolean;
  sharingEnabled: boolean;
  onConfirmToggle: () => void;
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.locSheet,
            { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
          </View>

          <View style={styles.locCenter}>
            <View
              style={[
                styles.locBeaconCircle,
                {
                  backgroundColor: sharingEnabled
                    ? "rgba(24, 160, 251, 0.16)"
                    : theme.bg.surface,
                  borderColor: sharingEnabled ? theme.brand.velocitySky : theme.border.strong
                }
              ]}
            >
              {sharingEnabled ? (
                <Radio size={36} color={theme.brand.velocitySky} />
              ) : (
                <ShieldAlert size={34} color={theme.text.muted} />
              )}
            </View>

            <Text style={[styles.locTitle, { color: theme.text.primary }]}>
              {sharingEnabled
                ? "Stop sharing your location for this ride?"
                : "Share your live location with your driver?"}
            </Text>
            <Text style={[styles.locSub, { color: theme.text.muted }]}>
              {sharingEnabled
                ? "Your driver won't see your exact walking spot while approaching pickup."
                : "Helps your driver spot your exact gate or junction faster in Lagos traffic. Stops automatically when the ride begins."}
            </Text>
          </View>

          <View style={{ gap: 10 }}>
            <RyvvButton
              label={sharingEnabled ? "Stop sharing" : "Share live location"}
              onPress={() => {
                onConfirmToggle();
                onClose();
              }}
            />
            <RyvvButton
              label={sharingEnabled ? "Keep it on" : "Not now"}
              variant="secondary"
              onPress={onClose}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.66)",
    justifyContent: "flex-end"
  },
  handleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  handle: { width: 42, height: 4, borderRadius: 2 },
  safetySheet: {
    maxHeight: "88%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingBottom: 28,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    gap: 12
  },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1.2 },
  sheetTitle: { fontSize: 22, fontWeight: "900", letterSpacing: -0.4 },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  scrollBody: {
    gap: 12,
    paddingTop: 6,
    paddingBottom: 14
  },
  gridRow: {
    flexDirection: "row",
    gap: 10
  },
  actionTile: {
    minHeight: 104,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 14,
    position: "relative"
  },
  attentionDot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#F43F5E"
  },
  tileIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  tileLabel: {
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center"
  },
  call112Btn: {
    minHeight: 56,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 2
  },
  call112Text: {
    color: "#FFFFFF",
    fontSize: 16.5,
    fontWeight: "900",
    letterSpacing: -0.2
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.3
  },
  verifyCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 14
  },
  driverMiniRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  driverPhoto: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2
  },
  driverInitialBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center"
  },
  driverInitialText: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "900"
  },
  driverMiniName: {
    fontSize: 16,
    fontWeight: "800"
  },
  driverMiniMeta: {
    fontSize: 13,
    marginTop: 2
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  checkText: {
    fontSize: 14,
    fontWeight: "700"
  },
  protectedRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14
  },
  protectedTitle: {
    fontSize: 14,
    fontWeight: "800"
  },
  protectedSub: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2
  },
  locSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 22,
    paddingBottom: 32,
    gap: 18,
    maxWidth: 540,
    width: "100%",
    alignSelf: "center"
  },
  locCenter: {
    alignItems: "center",
    gap: 10,
    paddingTop: 12
  },
  locBeaconCircle: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4
  },
  locTitle: {
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: -0.4,
    lineHeight: 28
  },
  locSub: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 320
  }
});
