import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import {
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneOff,
  ShieldCheck,
  Volume2,
  VolumeX,
  X
} from "lucide-react-native";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";
import { RyvvPressableScale } from "./RyvvMotion";

/**
 * "Contacting [Name]" Bottom Sheet — lets user pick Free Private RYVV Call (number hidden)
 * or Regular Carrier Phone Call (dials via native phone app).
 */
export function RyvvContactOptionsModal({
  visible,
  counterpartyName,
  counterpartyRole,
  phoneE164,
  onSelectFreeCall,
  onSelectRegularCall,
  onClose
}: {
  visible: boolean;
  counterpartyName: string;
  counterpartyRole: "driver" | "rider";
  phoneE164?: string | null;
  onSelectFreeCall: () => void;
  onSelectRegularCall: () => void;
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.contactSheet,
            { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
          </View>

          <View style={styles.contactHead}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.contactTitle, { color: theme.text.primary }]}>
                Contacting {counterpartyName}
              </Text>
              <Text style={[styles.contactSub, { color: theme.text.muted }]}>
                Free in-app calls keep your phone number private while coordinating pickup with your{" "}
                {counterpartyRole}.
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close contact options"
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <View style={{ gap: 10 }}>
            <RyvvButton
              label="Free private call"
              onPress={() => {
                onClose();
                onSelectFreeCall();
              }}
              leftIcon={<ShieldCheck size={18} color="#FFFFFF" />}
            />

            {phoneE164 ? (
              <RyvvButton
                label="Regular phone call"
                variant="secondary"
                onPress={() => {
                  onClose();
                  onSelectRegularCall();
                  void Linking.openURL(`tel:${phoneE164}`).catch(() => undefined);
                }}
                leftIcon={<Phone size={17} color={theme.text.primary} />}
              />
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export type ActiveCallPhase = "OUTGOING_RINGING" | "INCOMING_RINGING" | "CONNECTED";

/**
 * Full-Screen RYVV Private Voice Call Overlay.
 * Syncs live ringing / answered / ended state via Socket.IO between Rider and Driver apps.
 */
export function RyvvVoiceCallModal({
  visible,
  phase,
  counterpartyName,
  counterpartySubtitle,
  counterpartyAvatarUrl,
  onAccept,
  onEnd
}: {
  visible: boolean;
  phase: ActiveCallPhase;
  counterpartyName: string;
  counterpartySubtitle: string;
  counterpartyAvatarUrl?: string | null;
  onAccept?: () => void;
  onEnd: () => void;
}) {
  const { theme } = useRyvvTheme();
  const [speaker, setSpeaker] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setAvatarFailed(false);
  }, [counterpartyAvatarUrl, visible]);

  useEffect(() => {
    if (!visible) {
      setElapsedSec(0);
      setMuted(false);
      setSpeaker(false);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, useNativeDriver: true })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, visible]);

  useEffect(() => {
    if (!visible || phase !== "CONNECTED") {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase, visible]);

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");

  const statusText =
    phase === "CONNECTED"
      ? `Connected · ${mm}:${ss}`
      : phase === "INCOMING_RINGING"
        ? "Incoming RYVV private call..."
        : "Calling...";

  const haloScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.24] });
  const haloOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.42, 0.08] });

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onEnd}>
      <View style={styles.callScreen}>
        <View style={styles.callTopBadge}>
          <ShieldCheck size={14} color="#38BDF8" />
          <Text style={styles.callTopBadgeText}>RYVV PRIVATE CALL · NUMBER HIDDEN</Text>
        </View>

        <View style={styles.callCenter}>
          <View style={styles.avatarRingStage}>
            <Animated.View
              style={[
                styles.avatarHalo,
                {
                  borderColor: theme.brand.velocitySky,
                  transform: [{ scale: haloScale }],
                  opacity: haloOpacity
                }
              ]}
            />
            <View style={[styles.avatarInnerRing, { borderColor: theme.brand.velocitySky }]}>
              {counterpartyAvatarUrl && /^https?:\/\//i.test(counterpartyAvatarUrl) && !avatarFailed ? (
                <Image
                  source={{ uri: counterpartyAvatarUrl }}
                  style={styles.callAvatarImg}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <View style={[styles.callAvatarFallback, { backgroundColor: theme.brand.primary }]}>
                  <Text style={styles.callAvatarInitial}>
                    {counterpartyName.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Text style={styles.callName}>{counterpartyName}</Text>
          <Text style={styles.callSubtitle}>{counterpartySubtitle}</Text>
          <View style={styles.callStatusPill}>
            <View
              style={[
                styles.callStatusDot,
                { backgroundColor: phase === "CONNECTED" ? "#22C55E" : "#38BDF8" }
              ]}
            />
            <Text style={styles.callStatusText}>{statusText}</Text>
          </View>
        </View>

        {/* Bottom Controls */}
        <View style={styles.callControls}>
          {phase === "INCOMING_RINGING" && onAccept ? (
            <>
              <View style={styles.controlCol}>
                <RyvvPressableScale
                  scaleTo={0.92}
                  onPress={onEnd}
                  accessibilityLabel="Decline call"
                  style={[styles.roundBtn, { backgroundColor: "#E11D48" }]}
                >
                  <PhoneOff size={26} color="#FFFFFF" />
                </RyvvPressableScale>
                <Text style={styles.controlLabel}>Decline</Text>
              </View>

              <View style={styles.controlCol}>
                <RyvvPressableScale
                  scaleTo={0.92}
                  onPress={onAccept}
                  accessibilityLabel="Answer call"
                  style={[styles.roundBtn, { backgroundColor: "#16A34A" }]}
                >
                  <PhoneCall size={26} color="#FFFFFF" />
                </RyvvPressableScale>
                <Text style={styles.controlLabel}>Answer</Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.controlCol}>
                <RyvvPressableScale
                  scaleTo={0.92}
                  onPress={() => setSpeaker((s) => !s)}
                  accessibilityLabel="Toggle speaker"
                  style={[
                    styles.roundBtn,
                    { backgroundColor: speaker ? "#18A0FB" : "rgba(255,255,255,0.12)" }
                  ]}
                >
                  {speaker ? (
                    <Volume2 size={24} color="#FFFFFF" />
                  ) : (
                    <VolumeX size={24} color="#E2E8F0" />
                  )}
                </RyvvPressableScale>
                <Text style={styles.controlLabel}>Audio</Text>
              </View>

              <View style={styles.controlCol}>
                <RyvvPressableScale
                  scaleTo={0.92}
                  onPress={() => setMuted((m) => !m)}
                  accessibilityLabel="Toggle mute"
                  style={[
                    styles.roundBtn,
                    { backgroundColor: muted ? "#18A0FB" : "rgba(255,255,255,0.12)" }
                  ]}
                >
                  {muted ? (
                    <MicOff size={24} color="#FFFFFF" />
                  ) : (
                    <Mic size={24} color="#E2E8F0" />
                  )}
                </RyvvPressableScale>
                <Text style={styles.controlLabel}>{muted ? "Muted" : "Mute"}</Text>
              </View>

              <View style={styles.controlCol}>
                <RyvvPressableScale
                  scaleTo={0.92}
                  onPress={onEnd}
                  accessibilityLabel="End call"
                  style={[styles.roundBtn, { backgroundColor: "#E11D48" }]}
                >
                  <PhoneOff size={26} color="#FFFFFF" />
                </RyvvPressableScale>
                <Text style={styles.controlLabel}>End</Text>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.64)",
    justifyContent: "flex-end"
  },
  handleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  handle: { width: 42, height: 4, borderRadius: 2 },
  contactSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 16,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  contactHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  contactTitle: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.4
  },
  contactSub: {
    fontSize: 13.5,
    lineHeight: 19.5,
    marginTop: 6
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  callScreen: {
    flex: 1,
    backgroundColor: "#060B17",
    paddingTop: 60,
    paddingBottom: 56,
    paddingHorizontal: 24,
    justifyContent: "space-between",
    alignItems: "center"
  },
  callTopBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(24, 160, 251, 0.14)",
    borderColor: "rgba(56, 189, 248, 0.34)",
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  callTopBadgeText: {
    color: "#BAE6FD",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.9
  },
  callCenter: {
    alignItems: "center",
    gap: 10
  },
  avatarRingStage: {
    width: 170,
    height: 170,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8
  },
  avatarHalo: {
    position: "absolute",
    width: 164,
    height: 164,
    borderRadius: 82,
    borderWidth: 3,
    backgroundColor: "rgba(24, 160, 251, 0.18)"
  },
  avatarInnerRing: {
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 3,
    padding: 4,
    alignItems: "center",
    justifyContent: "center"
  },
  callAvatarImg: {
    width: 112,
    height: 112,
    borderRadius: 56
  },
  callAvatarFallback: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center"
  },
  callAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 42,
    fontWeight: "900"
  },
  callName: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -0.5
  },
  callSubtitle: {
    color: "#94A3B8",
    fontSize: 15,
    fontWeight: "600"
  },
  callStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.06)"
  },
  callStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  callStatusText: {
    color: "#F8FAFC",
    fontSize: 14.5,
    fontWeight: "700"
  },
  callControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    width: "100%",
    maxWidth: 360
  },
  controlCol: {
    alignItems: "center",
    gap: 10
  },
  roundBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center"
  },
  controlLabel: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "700"
  }
});
