import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Linking,
  Modal,
  Platform,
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
import type { TripCallSignalPayload } from "@ryvv/shared";
import { useRyvvAuth } from "../auth/AuthProvider";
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

interface MinimalPeerConnection {
  addTrack: (track: unknown, stream: unknown) => void;
  createOffer: () => Promise<{ sdp?: string; type: string }>;
  createAnswer: () => Promise<{ sdp?: string; type: string }>;
  setLocalDescription: (desc: unknown) => Promise<void>;
  setRemoteDescription: (desc: unknown) => Promise<void>;
  addIceCandidate: (cand: unknown) => Promise<void>;
  close: () => void;
  onicecandidate: ((ev: { candidate?: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null } | null }) => void) | null;
  ontrack: ((ev: { streams?: unknown[] }) => void) | null;
}

interface MinimalMediaStream {
  getAudioTracks: () => Array<{ enabled: boolean; stop: () => void }>;
  getTracks: () => Array<{ stop: () => void }>;
}

function isWebRtcRuntimeAvailable(): boolean {
  const g = globalThis as unknown as {
    RTCPeerConnection?: unknown;
    navigator?: { mediaDevices?: { getUserMedia?: unknown } };
  };
  return typeof g.RTCPeerConnection === "function" && typeof g.navigator?.mediaDevices?.getUserMedia === "function";
}

/**
 * Full-Screen RYVV Private Voice Call Overlay.
 * - On Web & EAS Native Builds with WebRTC: streams real two-way live microphone audio via
 *   RTCPeerConnection over Socket.IO signaling (SDP_OFFER / SDP_ANSWER / ICE_CANDIDATE) and
 *   fetches trip-scoped VoIP config from POST /v1/trips/:tripId/call-token (Agora/WebRTC ready).
 * - In Expo Go (where native WebRTC C++ libraries aren't bundled): clearly surfaces a 1-tap
 *   "Switch to Regular Phone Call" fallback so testers never experience silent confusion.
 */
export function RyvvVoiceCallModal({
  visible,
  phase,
  tripId,
  callId,
  isCaller,
  counterpartyName,
  counterpartySubtitle,
  counterpartyAvatarUrl,
  fallbackPhoneE164,
  onAccept,
  onEnd
}: {
  visible: boolean;
  phase: ActiveCallPhase;
  tripId?: string | null;
  callId?: string | null;
  isCaller?: boolean;
  counterpartyName: string;
  counterpartySubtitle: string;
  counterpartyAvatarUrl?: string | null;
  fallbackPhoneE164?: string | null;
  onAccept?: () => void;
  onEnd: () => void;
}) {
  const { theme } = useRyvvTheme();
  const { api, socket } = useRyvvAuth();
  const [speaker, setSpeaker] = useState(true);
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [audioStatus, setAudioStatus] = useState<"IDLE" | "LIVE" | "MIC_DENIED" | "EXPO_GO">("IDLE");

  const pulse = useRef(new Animated.Value(0)).current;
  const pcRef = useRef<MinimalPeerConnection | null>(null);
  const localStreamRef = useRef<MinimalMediaStream | null>(null);
  const remoteAudioElRef = useRef<{ srcObject?: unknown; volume?: number; play?: () => Promise<void>; pause?: () => void } | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [counterpartyAvatarUrl, visible]);

  useEffect(() => {
    if (!visible) {
      setElapsedSec(0);
      setMuted(false);
      setSpeaker(true);
      setAudioStatus("IDLE");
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

  // Apply live Mute toggle directly to captured microphone track
  useEffect(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }, [muted]);

  // Apply Audio volume toggle on remote audio playback element
  useEffect(() => {
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.volume = speaker ? 1.0 : 0.65;
    }
  }, [speaker]);

  // Live Two-Way WebRTC Audio Session (starts when call reaches CONNECTED)
  useEffect(() => {
    if (!visible || phase !== "CONNECTED" || !tripId || !callId) {
      return;
    }

    if (!isWebRtcRuntimeAvailable()) {
      setAudioStatus("EXPO_GO");
      return;
    }

    let disposed = false;
    const rawSocket = socket.raw;

    const cleanupMedia = () => {
      try {
        pcRef.current?.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
      try {
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      localStreamRef.current = null;
      try {
        remoteAudioElRef.current?.pause?.();
      } catch {
        // ignore
      }
      remoteAudioElRef.current = null;
    };

    const g = globalThis as unknown as {
      RTCPeerConnection: new (cfg: { iceServers: Array<{ urls: string[] }> }) => MinimalPeerConnection;
      navigator: { mediaDevices: { getUserMedia: (c: { audio: boolean; video: boolean }) => Promise<MinimalMediaStream> } };
      Audio?: new () => { autoplay: boolean; srcObject?: unknown; volume?: number; play?: () => Promise<void>; pause?: () => void };
    };

    const pendingCandidates: Array<{ candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null }> = [];
    let remoteDescSet = false;

    const onSignal = async (payload: TripCallSignalPayload) => {
      if (disposed || payload.tripId !== tripId || payload.callId !== callId) return;
      const pc = pcRef.current;
      if (!pc) return;

      try {
        if (payload.signal === "SDP_OFFER" && payload.sdp) {
          await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
          remoteDescSet = true;
          for (const c of pendingCandidates.splice(0)) {
            await pc.addIceCandidate(c).catch(() => undefined);
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (answer.sdp) {
            socket.emitCallSignal({
              tripId,
              callId,
              signal: "SDP_ANSWER",
              sdp: answer.sdp,
              timestampMs: Date.now()
            });
          }
        } else if (payload.signal === "SDP_ANSWER" && payload.sdp) {
          await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
          remoteDescSet = true;
          for (const c of pendingCandidates.splice(0)) {
            await pc.addIceCandidate(c).catch(() => undefined);
          }
        } else if (payload.signal === "ICE_CANDIDATE" && payload.candidate) {
          if (remoteDescSet) {
            await pc.addIceCandidate(payload.candidate).catch(() => undefined);
          } else {
            pendingCandidates.push(payload.candidate);
          }
        }
      } catch {
        // ignore transient WebRTC race
      }
    };

    rawSocket?.on("trip:call:signal", onSignal);

    void (async () => {
      try {
        const tokenRes = await api.getTripCallToken(tripId).catch(() => ({
          provider: "webrtc" as const,
          channelName: `ryvv_${tripId}`,
          expiresInSeconds: 900,
          webrtc: { iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }] }
        }));
        if (disposed) return;

        const stream = await g.navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;

        const iceServers = tokenRes.webrtc?.iceServers ?? [
          { urls: ["stun:stun.l.google.com:19302"] }
        ];
        const pc = new g.RTCPeerConnection({ iceServers });
        pcRef.current = pc;

        for (const track of stream.getAudioTracks()) {
          pc.addTrack(track, stream);
        }

        pc.onicecandidate = (ev) => {
          if (!ev.candidate || disposed) return;
          socket.emitCallSignal({
            tripId,
            callId,
            signal: "ICE_CANDIDATE",
            candidate: {
              candidate: ev.candidate.candidate,
              sdpMid: ev.candidate.sdpMid ?? null,
              sdpMLineIndex: ev.candidate.sdpMLineIndex ?? null
            },
            timestampMs: Date.now()
          });
        };

        pc.ontrack = (ev) => {
          const remoteStream = ev.streams?.[0];
          if (!remoteStream || !g.Audio) return;
          const audioEl = new g.Audio();
          audioEl.autoplay = true;
          audioEl.srcObject = remoteStream;
          audioEl.volume = 1.0;
          remoteAudioElRef.current = audioEl;
          void audioEl.play?.().catch(() => undefined);
        };

        setAudioStatus("LIVE");

        if (isCaller) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (offer.sdp && !disposed) {
            socket.emitCallSignal({
              tripId,
              callId,
              signal: "SDP_OFFER",
              sdp: offer.sdp,
              timestampMs: Date.now()
            });
          }
        }
      } catch {
        if (!disposed) {
          setAudioStatus("MIC_DENIED");
        }
      }
    })();

    return () => {
      disposed = true;
      rawSocket?.off("trip:call:signal", onSignal);
      cleanupMedia();
    };
  }, [api, callId, isCaller, phase, socket, tripId, visible]);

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

          {phase === "CONNECTED" && audioStatus === "LIVE" ? (
            <Text style={styles.audioLiveCaption}>Encrypted voice audio active</Text>
          ) : null}

          {phase === "CONNECTED" && audioStatus === "MIC_DENIED" ? (
            <Text style={styles.audioWarnCaption}>
              Allow microphone access in your browser/device settings for live voice.
            </Text>
          ) : null}

          {phase === "CONNECTED" && audioStatus === "EXPO_GO" && Platform.OS !== "web" ? (
            <View style={styles.expoGoAudioBox}>
              <Text style={styles.audioWarnCaption}>
                Live VoIP audio activates in the standalone RYVV APK build (Expo Go doesn&apos;t
                bundle native WebRTC).
              </Text>
              {fallbackPhoneE164 ? (
                <Pressable
                  onPress={() => {
                    onEnd();
                    void Linking.openURL(`tel:${fallbackPhoneE164}`).catch(() => undefined);
                  }}
                  style={styles.switchPhoneBtn}
                >
                  <Phone size={14} color="#FFFFFF" />
                  <Text style={styles.switchPhoneText}>Switch to regular phone call</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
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
  audioLiveCaption: {
    color: "#4ADE80",
    fontSize: 12.5,
    fontWeight: "700",
    marginTop: 4
  },
  audioWarnCaption: {
    color: "#94A3B8",
    fontSize: 12.5,
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 290,
    marginTop: 4
  },
  expoGoAudioBox: {
    alignItems: "center",
    gap: 10,
    marginTop: 6,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  switchPhoneBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#0B4FD9",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  switchPhoneText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800"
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
