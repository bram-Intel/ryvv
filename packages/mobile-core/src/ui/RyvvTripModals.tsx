import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle
} from "react-native";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Clock,
  FileText,
  Headphones,
  Phone,
  RotateCcw,
  Route,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  X
} from "lucide-react-native";
import {
  formatCommissionPercent,
  formatNgnFromKobo,
  type TripChatMessagePayload
} from "@ryvv/shared";
import type { TripHistoryDriverSummary, TripRecord } from "../api/client";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvBadge } from "./RyvvBadge";
import { RyvvButton } from "./RyvvButton";
import { RyvvInteractiveMap } from "./RyvvInteractiveMap";
import { RyvvPressableScale, RyvvValuePop } from "./RyvvMotion";

const RIDER_QUICK_REPLIES = [
  "I'm at the gate",
  "Coming out in 1 min",
  "Wearing a blue shirt",
  "Please call when outside"
];

const DRIVER_QUICK_REPLIES = [
  "I'm 2 mins away",
  "Arrived at pickup",
  "Light traffic ahead",
  "Please confirm landmark"
];

const STAR_CAPTIONS: Record<number, string> = {
  1: "Needs serious attention",
  2: "Could be better",
  3: "Good ride",
  4: "Great experience",
  5: "Outstanding trip!"
};

function formatDayHeading(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
}

function formatClock(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

/**
 * Interactive swipe-down-to-dismiss bottom sheet container for all RYVV modals.
 */
function RyvvSwipeDownSheet({
  visible,
  onClose,
  style,
  handleColor,
  children
}: {
  visible: boolean;
  onClose: () => void;
  style?: StyleProp<ViewStyle>;
  handleColor: string;
  children: ReactNode;
}) {
  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
  }, [translateY, visible]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
      onPanResponderMove: (_e, g) => {
        if (g.dy > 0) {
          translateY.setValue(g.dy);
        }
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy > 90 || g.vy > 0.7) {
          Animated.timing(translateY, {
            toValue: 480,
            duration: 180,
            useNativeDriver: true
          }).start(() => {
            translateY.setValue(0);
            onCloseRef.current();
          });
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            tension: 160,
            friction: 16,
            useNativeDriver: true
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          tension: 160,
          friction: 16,
          useNativeDriver: true
        }).start();
      }
    })
  ).current;

  return (
    <Animated.View style={[style, { transform: [{ translateY }] }]}>
      <View {...panResponder.panHandlers} style={styles.dragZone}>
        <View style={styles.handleRow}>
          <View style={[styles.handle, { backgroundColor: handleColor }]} />
        </View>
      </View>
      {children}
    </Animated.View>
  );
}

/**
 * Real-Time Private In-Trip Chat Modal (shared between Rider & Driver apps).
 * Features dismissible safety banner, date headers, [Auto] greetings, structured Call timeline cards,
 * shielded call trigger, delivery checkmarks, and quick replies.
 */
export function RyvvTripChatModal({
  visible,
  tripId,
  counterpartyName,
  counterpartyAvatarUrl,
  role,
  onPressCall,
  onClose
}: {
  visible: boolean;
  tripId: string | null;
  counterpartyName: string;
  counterpartyAvatarUrl?: string | null;
  role: "RIDER" | "DRIVER";
  onPressCall?: () => void;
  onClose: () => void;
}) {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket, session } = useRyvvAuth();
  const [messages, setMessages] = useState<TripChatMessagePayload[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showSafetyBanner, setShowSafetyBanner] = useState(true);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => {
    if (!visible || !tripId) return;
    let active = true;
    void api
      .getTripMessages(tripId)
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch(() => undefined);

    const raw = socket.raw;
    const onMsg = (msg: TripChatMessagePayload) => {
      if (msg.tripId !== tripId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    raw?.on("trip:chat:message", onMsg);
    return () => {
      active = false;
      raw?.off("trip:chat:message", onMsg);
    };
  }, [api, socket, tripId, visible]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  }, [messages.length]);

  const handleSend = async (textOverride?: string) => {
    const clean = (textOverride ?? draft).trim();
    if (!tripId || !clean || sending) return;
    setSending(true);
    try {
      const res = await api.sendTripMessage(tripId, clean);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      if (!textOverride) setDraft("");
    } catch {
      // ignore transient network drop
    } finally {
      setSending(false);
    }
  };

  const quickReplies = role === "DRIVER" ? DRIVER_QUICK_REPLIES : RIDER_QUICK_REPLIES;
  const initials = counterpartyName.trim().slice(0, 1).toUpperCase() || "R";
  const counterpartyLabel = role === "RIDER" ? "Driver" : "Passenger";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <RyvvSwipeDownSheet
          visible={visible}
          onClose={onClose}
          handleColor={theme.border.strong}
          style={[
            styles.chatSheet,
            { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
          ]}
        >
          {/* Counterparty Identity Header + Shielded Call Action */}
          <View style={[styles.sheetHeader, { borderBottomColor: theme.border.subtle }]}>
            <View style={styles.chatHeaderIdentity}>
              {counterpartyAvatarUrl ? (
                <Image
                  source={{ uri: counterpartyAvatarUrl }}
                  style={[styles.chatAvatarImg, { borderColor: theme.border.brand }]}
                />
              ) : (
                <View style={[styles.chatAvatar, { backgroundColor: theme.brand.primary }]}>
                  <Text style={styles.chatAvatarInitial}>{initials}</Text>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.sheetTitle, { color: theme.text.primary }]} numberOfLines={1}>
                  {counterpartyName}
                </Text>
                <Text style={[styles.privacyText, { color: theme.text.muted }]}>
                  {counterpartyLabel}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {onPressCall ? (
                <RyvvPressableScale
                  scaleTo={0.9}
                  onPress={onPressCall}
                  accessibilityLabel={`Call ${counterpartyName}`}
                  style={[
                    styles.headerCallBtn,
                    { backgroundColor: theme.bg.subtleTint, borderColor: theme.border.brand }
                  ]}
                >
                  <Phone size={16} color={theme.brand.velocitySky} />
                </RyvvPressableScale>
              ) : null}
              <Pressable
                onPress={onClose}
                style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
                accessibilityLabel="Close messages"
              >
                <X size={18} color={theme.text.primary} />
              </Pressable>
            </View>
          </View>

          {/* Dismissible Safety Notice Banner */}
          {showSafetyBanner ? (
            <View
              style={[
                styles.safetyNoticeCard,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
              ]}
            >
              <View style={[styles.safetyShieldDot, { backgroundColor: theme.bg.subtleTint }]}>
                <ShieldCheck size={17} color={theme.brand.velocitySky} />
              </View>
              <Text style={[styles.safetyNoticeText, { color: theme.text.secondary }]}>
                For your safety, keep communication in this chat and don&apos;t share personal
                details.
              </Text>
              <Pressable
                onPress={() => setShowSafetyBanner(false)}
                hitSlop={8}
                accessibilityLabel="Dismiss safety notice"
              >
                <X size={16} color={theme.text.muted} />
              </Pressable>
            </View>
          ) : null}

          {/* Messages Viewport */}
          <ScrollView
            ref={scrollRef}
            style={styles.msgScroll}
            contentContainerStyle={styles.msgList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 ? (
              <View style={styles.emptyChatWrap}>
                <Text style={[styles.emptyChatTitle, { color: theme.text.primary }]}>
                  Message {counterpartyName}
                </Text>
                <Text style={[styles.emptyChat, { color: theme.text.muted }]}>
                  Coordinate pickup landmarks quickly here. Your personal phone number stays hidden.
                </Text>
              </View>
            ) : (
              messages.map((m, idx) => {
                const mine = m.senderUserId === session?.user.id;
                const prev = idx > 0 ? messages[idx - 1] : null;
                const showDateHeader =
                  !prev ||
                  new Date(prev.createdAtIso).toDateString() !==
                    new Date(m.createdAtIso).toDateString();
                const msgType = m.messageType ?? "TEXT";
                const isCallEvent =
                  msgType === "CALL_OUTGOING" ||
                  msgType === "CALL_INCOMING" ||
                  msgType === "CALL_MISSED";
                const callHeading = isCallEvent
                  ? msgType === "CALL_MISSED"
                    ? "Missed Call"
                    : mine
                      ? "Outgoing Call"
                      : "Incoming Call"
                  : null;

                return (
                  <View key={m.id} style={{ gap: 8 }}>
                    {showDateHeader ? (
                      <Text style={[styles.dateDividerText, { color: theme.text.muted }]}>
                        {formatDayHeading(m.createdAtIso)}
                      </Text>
                    ) : null}

                    {isCallEvent ? (
                      <View
                        style={[
                          styles.callBubble,
                          mine
                            ? [
                                styles.bubbleMine,
                                {
                                  backgroundColor: isDark
                                    ? "rgba(11, 79, 217, 0.34)"
                                    : theme.bg.subtleTint,
                                  borderColor: theme.border.brand,
                                  borderWidth: 1
                                }
                              ]
                            : [
                                styles.bubbleOther,
                                {
                                  backgroundColor: theme.bg.surface,
                                  borderColor: theme.border.subtle
                                }
                              ]
                        ]}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={[styles.callBubbleTitle, { color: theme.text.primary }]}>
                            {callHeading}
                          </Text>
                          <View style={styles.callBubbleMetaRow}>
                            {mine ? (
                              <ArrowUpRight size={13} color={theme.brand.velocitySky} />
                            ) : (
                              <ArrowDownLeft
                                size={13}
                                color={
                                  msgType === "CALL_MISSED"
                                    ? theme.semantic.dangerText
                                    : theme.semantic.successText
                                }
                              />
                            )}
                            <Text style={[styles.callBubbleTime, { color: theme.text.muted }]}>
                              {formatClock(m.createdAtIso)}
                              {m.body && m.body !== "Voice call" && m.body !== "Incoming call"
                                ? ` · ${m.body}`
                                : ""}
                            </Text>
                          </View>
                        </View>
                        <View
                          style={[
                            styles.callBubbleIconCircle,
                            { backgroundColor: theme.bg.canvas }
                          ]}
                        >
                          <Phone size={16} color={theme.text.primary} />
                        </View>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.bubble,
                          mine
                            ? [styles.bubbleMine, { backgroundColor: theme.brand.primary }]
                            : [
                                styles.bubbleOther,
                                {
                                  backgroundColor: theme.bg.surface,
                                  borderColor: theme.border.subtle
                                }
                              ]
                        ]}
                      >
                        <Text
                          style={[
                            styles.bubbleText,
                            { color: mine ? "#FFFFFF" : theme.text.primary }
                          ]}
                        >
                          {m.body}
                        </Text>
                        <View style={styles.bubbleFootRow}>
                          {msgType === "AUTO" ? (
                            <Text
                              style={[
                                styles.autoTag,
                                { color: mine ? "rgba(255,255,255,0.72)" : theme.text.muted }
                              ]}
                            >
                              [Auto]
                            </Text>
                          ) : null}
                          <Text
                            style={[
                              styles.bubbleTime,
                              { color: mine ? "rgba(255,255,255,0.76)" : theme.text.muted }
                            ]}
                          >
                            {formatClock(m.createdAtIso)}
                          </Text>
                          {mine ? <Check size={12} color="rgba(255,255,255,0.84)" /> : null}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* Anchored Bottom Tray: Quick Replies + Composer Dock */}
          <View
            style={[
              styles.bottomTray,
              {
                backgroundColor: isDark ? theme.bg.surfaceElevated : theme.bg.canvas,
                borderTopColor: theme.border.subtle
              }
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickRow}
              keyboardShouldPersistTaps="handled"
            >
              {quickReplies.map((q) => (
                <RyvvPressableScale
                  key={q}
                  scaleTo={0.95}
                  disabled={sending}
                  onPress={() => void handleSend(q)}
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: isDark ? theme.bg.surface : theme.bg.subtleTint,
                      borderColor: isDark ? theme.border.strong : theme.border.brand
                    }
                  ]}
                >
                  <Text style={[styles.quickChipText, { color: theme.text.brandAccent }]}>{q}</Text>
                </RyvvPressableScale>
              ))}
            </ScrollView>

            <View style={styles.composerRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Be polite while chatting"
                placeholderTextColor={theme.text.muted}
                style={[
                  styles.chatInput,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: theme.border.strong,
                    color: theme.text.primary
                  }
                ]}
                onSubmitEditing={() => void handleSend()}
              />
              <RyvvPressableScale
                scaleTo={0.9}
                disabled={!draft.trim() || sending}
                onPress={() => void handleSend()}
                style={[
                  styles.sendBtn,
                  {
                    backgroundColor: theme.brand.primary,
                    opacity: !draft.trim() || sending ? 0.42 : 1
                  }
                ]}
              >
                <Send size={17} color="#FFFFFF" />
              </RyvvPressableScale>
            </View>
          </View>
        </RyvvSwipeDownSheet>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const RATING_TAGS = [
  "Polite driver",
  "Arrived quickly",
  "Clean & neat",
  "Safe driving",
  "Great AC",
  "Smooth route"
];

/**
 * Post-Trip 1-5 Star Interactive Rating Modal.
 */
export function RyvvTripRatingModal({
  visible,
  tripId,
  subjectName,
  subjectAvatarUrl,
  fareLabel,
  onDone
}: {
  visible: boolean;
  tripId: string | null;
  subjectName: string;
  subjectAvatarUrl?: string | null;
  fareLabel?: string;
  onDone: () => void;
}) {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();
  const [stars, setStars] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>(["Safe driving"]);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 4)
    );
  };

  const handleSubmit = async () => {
    if (!tripId) {
      onDone();
      return;
    }
    setSubmitting(true);
    try {
      await api.rateTrip(tripId, {
        stars,
        tags: selectedTags,
        comment: comment.trim() || undefined
      });
    } catch {
      // gracefully close even if already rated
    } finally {
      setSubmitting(false);
      onDone();
    }
  };

  const initials = subjectName.trim().slice(0, 1).toUpperCase() || "R";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDone} />
        <RyvvSwipeDownSheet
          visible={visible}
          onClose={onDone}
          handleColor={theme.border.strong}
          style={[styles.ratingSheet, { backgroundColor: theme.bg.canvas }]}
        >
          <View style={styles.ratingHead}>
            <View style={styles.ratingIdentityRow}>
              {subjectAvatarUrl ? (
                <Image
                  source={{ uri: subjectAvatarUrl }}
                  style={[styles.chatAvatarImg, { borderColor: theme.border.brand }]}
                />
              ) : (
                <View style={[styles.chatAvatar, { backgroundColor: theme.brand.primary }]}>
                  <Text style={styles.chatAvatarInitial}>{initials}</Text>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                  TRIP COMPLETED
                </Text>
                <Text style={[styles.sheetTitle, { color: theme.text.primary }]} numberOfLines={1}>
                  Rate {subjectName}
                </Text>
                {fareLabel ? (
                  <Text style={[styles.ratingSub, { color: theme.text.muted }]}>
                    Final fare {fareLabel} · Receipt emailed if on file
                  </Text>
                ) : null}
              </View>
            </View>
            <Pressable
              onPress={onDone}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <View style={styles.starsBlock}>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((n) => {
                const filled = n <= stars;
                return (
                  <RyvvPressableScale key={n} scaleTo={0.85} onPress={() => setStars(n)}>
                    <RyvvValuePop triggerKey={stars === n ? `star-${n}` : "idle"}>
                      <Star
                        size={38}
                        color={filled ? theme.brand.velocitySky : theme.border.strong}
                        fill={filled ? theme.brand.velocitySky : "transparent"}
                      />
                    </RyvvValuePop>
                  </RyvvPressableScale>
                );
              })}
            </View>
            <Text style={[styles.starCaption, { color: theme.text.brandAccent }]}>
              {STAR_CAPTIONS[stars] ?? "Great ride"}
            </Text>
          </View>

          <View style={styles.tagsWrap}>
            {RATING_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <RyvvPressableScale
                  key={tag}
                  scaleTo={0.95}
                  onPress={() => toggleTag(tag)}
                  style={[
                    styles.tagPill,
                    {
                      backgroundColor: active ? theme.bg.subtleTint : theme.bg.surface,
                      borderColor: active ? theme.border.brand : theme.border.subtle
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.tagText,
                      { color: active ? theme.text.brandAccent : theme.text.secondary }
                    ]}
                  >
                    {tag}
                  </Text>
                </RyvvPressableScale>
              );
            })}
          </View>

          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Optional compliment or note..."
            placeholderTextColor={theme.text.muted}
            style={[
              styles.commentInput,
              {
                backgroundColor: theme.bg.surface,
                borderColor: theme.border.subtle,
                color: theme.text.primary
              }
            ]}
          />

          <RyvvButton
            label={`Submit ${stars}-Star Rating`}
            loading={submitting}
            onPress={() => void handleSubmit()}
          />
          <RyvvButton label="Skip for now" variant="ghost" onPress={onDone} />
        </RyvvSwipeDownSheet>
      </View>
    </Modal>
  );
}

/**
 * Rich Completed Trip Details & Itemized Receipt Bottom Sheet.
 * Includes embedded route map, pickup/dropoff timestamps, duration & distance, interactive Driver card
 * with Call & Rating, 4 quick actions (Receipt, Support, Repeat ride, Return route), payment breakdown,
 * and soft "Remove from history" for riders.
 */
export function RyvvTripReceiptModal({
  trip,
  perspective,
  onClose,
  onPrimaryAction,
  primaryActionLabel,
  onRepeatRide,
  onReturnRoute,
  onOpenSupport,
  onInspectDriver,
  onRateTrip,
  onRemoveFromHistory
}: {
  trip: TripRecord | null;
  perspective: "DRIVER" | "RIDER";
  onClose: () => void;
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
  onRepeatRide?: (trip: TripRecord) => void;
  onReturnRoute?: (trip: TripRecord) => void;
  onOpenSupport?: (trip: TripRecord) => void;
  onInspectDriver?: (driver: TripHistoryDriverSummary) => void;
  onRateTrip?: (trip: TripRecord) => void;
  onRemoveFromHistory?: (trip: TripRecord) => Promise<void> | void;
}) {
  const { theme } = useRyvvTheme();
  const [removing, setRemoving] = useState(false);

  if (!trip) return null;

  const cancelled =
    trip.status === "CANCELLED_BY_RIDER" ||
    trip.status === "CANCELLED_BY_DRIVER" ||
    trip.status === "EXPIRED" ||
    trip.status === "NO_DRIVER_FOUND";
  const grossFareKobo = cancelled ? 0 : (trip.agreedFareKobo ?? trip.proposedFareKobo);
  const commissionKobo = cancelled ? 0 : (trip.platformCommissionKobo ?? 0);
  const stateLevyKobo = cancelled ? 0 : (trip.stateLevyKobo ?? 0);
  const bookingFeeKobo = cancelled ? 0 : (trip.riderBookingFeeKobo ?? 0);
  const driverNetKobo = cancelled
    ? 0
    : (trip.driverNetKobo ?? Math.max(0, grossFareKobo - commissionKobo - stateLevyKobo));
  const riderTotalKobo = grossFareKobo + bookingFeeKobo;
  const distKm = (trip.estimatedDistanceM / 1000).toFixed(1);
  const durationMin = Math.max(
    1,
    Math.round((trip.actualDurationS ?? trip.estimatedDurationS) / 60)
  );

  const headerDate = new Date(trip.createdAt).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric"
  });
  const headerTime = formatClock(trip.createdAt);
  const pickupClock = formatClock(trip.startedAt ?? trip.createdAt);
  const dropoffClock = formatClock(trip.completedAt);

  const statusLabel =
    trip.status === "COMPLETED"
      ? "Completed"
      : trip.status === "CANCELLED_BY_RIDER"
        ? "Cancelled by rider"
        : trip.status === "CANCELLED_BY_DRIVER"
          ? "Cancelled by driver"
          : trip.status.replace(/_/g, " ");

  const handleShareReceipt = async () => {
    const lines = [
      `RYVV Trip Receipt · #${trip.id.slice(0, 8).toUpperCase()}`,
      `${headerDate} · ${headerTime}`,
      `Status: ${statusLabel}`,
      `From: ${trip.pickupAddress}`,
      `To: ${trip.dropoffAddress}`,
      `Distance: ${distKm} km · Duration: ${durationMin} min`,
      trip.driverSummary
        ? `Driver: ${trip.driverSummary.fullName} (${trip.driverSummary.vehicleSummary}${trip.driverSummary.plateNumber ? `, ${trip.driverSummary.plateNumber}` : ""})`
        : "",
      `Payment: ${trip.paymentMethod === "CARD" ? "Paystack Digital" : "Cash / Transfer"}`,
      `Total Paid: ${formatNgnFromKobo(riderTotalKobo)}`
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await Share.share({ message: lines, title: "RYVV Trip Receipt" });
    } catch {
      // ignore dismiss
    }
  };

  const handleConfirmRemove = () => {
    if (!onRemoveFromHistory) return;
    if (Platform.OS === "web") {
      void Promise.resolve(onRemoveFromHistory(trip)).finally(() => setRemoving(false));
      return;
    }
    Alert.alert(
      "Remove from history?",
      "This hides the trip from your personal activity list. Receipts and safety records remain protected.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            setRemoving(true);
            void Promise.resolve(onRemoveFromHistory(trip)).finally(() => setRemoving(false));
          }
        }
      ]
    );
  };

  return (
    <Modal visible={Boolean(trip)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <RyvvSwipeDownSheet
          visible={Boolean(trip)}
          onClose={onClose}
          handleColor={theme.border.strong}
          style={[styles.detailSheet, { backgroundColor: theme.bg.canvas }]}
        >
          {/* Centered Date Header + Close */}
          <View style={styles.detailHeader}>
            <View style={{ width: 36 }} />
            <View style={{ alignItems: "center", flex: 1 }}>
              <Text style={[styles.detailDateTitle, { color: theme.text.primary }]}>
                {headerDate}
              </Text>
              <Text style={[styles.detailDateSub, { color: theme.text.muted }]}>
                {headerTime} · #{trip.id.slice(0, 8).toUpperCase()}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              accessibilityLabel="Close trip details"
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.detailScrollBody}
          >
            {/* Route Card with Embedded Mini Map Preview */}
            <View
              style={[
                styles.receiptCard,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, gap: 14 }
              ]}
            >
              <View style={styles.miniMapBox}>
                <RyvvInteractiveMap
                  pickup={{
                    name: trip.pickupAddress,
                    address: trip.pickupAddress,
                    lat: trip.pickupLat,
                    lng: trip.pickupLng
                  }}
                  dropoff={{
                    name: trip.dropoffAddress,
                    address: trip.dropoffAddress,
                    lat: trip.dropoffLat,
                    lng: trip.dropoffLng
                  }}
                  compactPreview
                  showPickupCallout={false}
                  height={138}
                />
              </View>

              <View style={styles.tierStatusRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.tierHeading, { color: theme.text.primary }]}>
                    {trip.categoryName ?? "City ride"}
                  </Text>
                  <Text style={[styles.tierSub, { color: theme.text.muted }]}>
                    Ride · {statusLabel}
                  </Text>
                </View>
                <RyvvBadge
                  label={statusLabel}
                  tone={cancelled ? "danger" : trip.status === "COMPLETED" ? "success" : "brand"}
                />
              </View>

              {/* Pickup -> Dropoff Timeline with Timestamps */}
              <View style={styles.routeTimelineRow}>
                <View style={styles.routeDotsCol}>
                  <View style={[styles.routeDotPickup, { borderColor: theme.brand.velocitySky }]} />
                  <View style={[styles.routeDotLine, { backgroundColor: theme.border.strong }]} />
                  <View style={[styles.routeDotDrop, { backgroundColor: theme.text.primary }]} />
                </View>
                <View style={{ flex: 1, gap: 12 }}>
                  <View style={styles.stopTimeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.routeMicro, { color: theme.text.muted }]}>PICKUP</Text>
                      <Text style={[styles.routeAddrText, { color: theme.text.primary }]}>
                        {trip.pickupAddress}
                      </Text>
                    </View>
                    {pickupClock ? (
                      <Text style={[styles.stopClockText, { color: theme.text.muted }]}>
                        {pickupClock}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.stopTimeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.routeMicro, { color: theme.text.muted }]}>
                        DESTINATION
                      </Text>
                      <Text style={[styles.routeAddrText, { color: theme.text.primary }]}>
                        {trip.dropoffAddress}
                      </Text>
                    </View>
                    {dropoffClock ? (
                      <Text style={[styles.stopClockText, { color: theme.text.muted }]}>
                        {dropoffClock}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Duration & Distance Row */}
              <View style={[styles.metricsRow, { borderTopColor: theme.border.subtle }]}>
                <View style={styles.metricItem}>
                  <Clock size={17} color={theme.text.muted} />
                  <View>
                    <Text style={[styles.metricLabel, { color: theme.text.muted }]}>Duration</Text>
                    <Text style={[styles.metricVal, { color: theme.text.primary }]}>
                      {durationMin} min
                    </Text>
                  </View>
                </View>
                <View style={styles.metricItem}>
                  <Route size={17} color={theme.text.muted} />
                  <View>
                    <Text style={[styles.metricLabel, { color: theme.text.muted }]}>Distance</Text>
                    <Text style={[styles.metricVal, { color: theme.text.primary }]}>
                      {distKm} km
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Interactive Driver Card + Rating (Rider Perspective) */}
            {perspective === "RIDER" && trip.driverSummary ? (
              <View
                style={[
                  styles.receiptCard,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, gap: 12 }
                ]}
              >
                <View style={styles.driverDetailRow}>
                  <Pressable
                    onPress={() => onInspectDriver?.(trip.driverSummary!)}
                    style={styles.driverIdentityPress}
                  >
                    {trip.driverSummary.avatarUrl ? (
                      <Image
                        source={{ uri: trip.driverSummary.avatarUrl }}
                        style={[styles.driverPhoto, { borderColor: theme.brand.velocitySky }]}
                      />
                    ) : (
                      <View
                        style={[styles.driverPhotoFallback, { backgroundColor: theme.brand.primary }]}
                      >
                        <Text style={styles.driverPhotoInitial}>
                          {trip.driverSummary.fullName.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[styles.driverCardName, { color: theme.text.primary }]}
                        numberOfLines={1}
                      >
                        {trip.driverSummary.fullName}
                      </Text>
                      <Text
                        style={[styles.driverCardVeh, { color: theme.text.muted }]}
                        numberOfLines={2}
                      >
                        {trip.driverSummary.vehicleSummary}
                        {trip.driverSummary.plateNumber
                          ? `, ${trip.driverSummary.plateNumber}`
                          : ""}
                      </Text>
                    </View>
                  </Pressable>

                  {trip.driverSummary.phoneE164 ? (
                    <RyvvPressableScale
                      scaleTo={0.9}
                      onPress={() =>
                        void Linking.openURL(`tel:${trip.driverSummary!.phoneE164}`).catch(
                          () => undefined
                        )
                      }
                      accessibilityLabel={`Call ${trip.driverSummary.fullName}`}
                      style={[
                        styles.driverCallCircle,
                        { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                      ]}
                    >
                      <Phone size={18} color={theme.text.primary} />
                    </RyvvPressableScale>
                  ) : null}
                </View>

                {trip.myRating ? (
                  <View style={[styles.ratedRow, { borderTopColor: theme.border.subtle }]}>
                    <Text style={[styles.ratedLabel, { color: theme.text.secondary }]}>
                      You rated:
                    </Text>
                    <View style={{ flexDirection: "row", gap: 5 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={19}
                          color={n <= trip.myRating!.stars ? "#F59E0B" : theme.border.strong}
                          fill={n <= trip.myRating!.stars ? "#F59E0B" : "transparent"}
                        />
                      ))}
                    </View>
                  </View>
                ) : trip.status === "COMPLETED" && onRateTrip ? (
                  <Pressable
                    onPress={() => onRateTrip(trip)}
                    style={[styles.ratedRow, { borderTopColor: theme.border.subtle }]}
                  >
                    <Text style={[styles.rateLinkText, { color: theme.text.brandAccent }]}>
                      Tap to rate {trip.driverSummary.fullName}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 4 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={17} color={theme.border.strong} />
                      ))}
                    </View>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {/* 4 Circular Quick Actions (Rider Perspective) */}
            {perspective === "RIDER" ? (
              <View
                style={[
                  styles.receiptCard,
                  styles.quickActionsBar,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <RyvvPressableScale
                  scaleTo={0.93}
                  onPress={() => void handleShareReceipt()}
                  style={styles.quickActionCol}
                >
                  <View style={[styles.quickActionCircle, { backgroundColor: theme.bg.canvas }]}>
                    <FileText size={20} color={theme.text.primary} />
                  </View>
                  <Text style={[styles.quickActionLabel, { color: theme.text.primary }]}>
                    Receipt
                  </Text>
                </RyvvPressableScale>

                <RyvvPressableScale
                  scaleTo={0.93}
                  onPress={() => onOpenSupport?.(trip)}
                  style={styles.quickActionCol}
                >
                  <View style={[styles.quickActionCircle, { backgroundColor: theme.bg.canvas }]}>
                    <Headphones size={20} color={theme.text.primary} />
                  </View>
                  <Text style={[styles.quickActionLabel, { color: theme.text.primary }]}>
                    Support
                  </Text>
                </RyvvPressableScale>

                <RyvvPressableScale
                  scaleTo={0.93}
                  onPress={() => onRepeatRide?.(trip)}
                  style={styles.quickActionCol}
                >
                  <View style={[styles.quickActionCircle, { backgroundColor: theme.bg.canvas }]}>
                    <RotateCcw size={20} color={theme.brand.velocitySky} />
                  </View>
                  <Text style={[styles.quickActionLabel, { color: theme.text.primary }]}>
                    Repeat{"\n"}ride
                  </Text>
                </RyvvPressableScale>

                <RyvvPressableScale
                  scaleTo={0.93}
                  onPress={() => onReturnRoute?.(trip)}
                  style={styles.quickActionCol}
                >
                  <View style={[styles.quickActionCircle, { backgroundColor: theme.bg.canvas }]}>
                    <ArrowLeftRight size={20} color={theme.brand.velocitySky} />
                  </View>
                  <Text style={[styles.quickActionLabel, { color: theme.text.primary }]}>
                    Return{"\n"}route
                  </Text>
                </RyvvPressableScale>
              </View>
            ) : null}

            {/* Itemized Financial Breakdown */}
            <View
              style={[
                styles.receiptCard,
                { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle, gap: 9 }
              ]}
            >
              {perspective === "DRIVER" ? (
                <>
                  <View style={styles.finRow}>
                    <Text style={[styles.finLabel, { color: theme.text.secondary }]}>Gross Fare</Text>
                    <Text style={[styles.finVal, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(grossFareKobo)}
                    </Text>
                  </View>
                  <View style={styles.finRow}>
                    <Text style={[styles.finLabel, { color: theme.text.secondary }]}>
                      Platform Commission{" "}
                      {trip.appliedCommissionBps != null
                        ? `(${formatCommissionPercent(trip.appliedCommissionBps)})`
                        : ""}
                    </Text>
                    <Text style={[styles.finVal, { color: theme.semantic.warningText }]}>
                      -{formatNgnFromKobo(commissionKobo)}
                    </Text>
                  </View>
                  <View style={styles.finRow}>
                    <Text style={[styles.finLabel, { color: theme.text.secondary }]}>
                      Lagos State Road Levy
                    </Text>
                    <Text style={[styles.finVal, { color: theme.text.muted }]}>
                      -{formatNgnFromKobo(stateLevyKobo)}
                    </Text>
                  </View>
                  <View style={[styles.finTotalRow, { borderTopColor: theme.border.subtle }]}>
                    <Text style={[styles.finTotalLabel, { color: theme.text.primary }]}>
                      Your Net Earnings
                    </Text>
                    <Text
                      style={[
                        styles.finTotalVal,
                        {
                          color: cancelled ? theme.semantic.dangerText : theme.semantic.successText
                        }
                      ]}
                    >
                      {formatNgnFromKobo(driverNetKobo)}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <Text style={[styles.paidHeading, { color: theme.text.primary }]}>I paid</Text>
                  <View style={styles.finRow}>
                    <Text style={[styles.finLabel, { color: theme.text.secondary }]}>Fare</Text>
                    <Text style={[styles.finVal, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(grossFareKobo)}
                    </Text>
                  </View>
                  {bookingFeeKobo > 0 ? (
                    <View style={styles.finRow}>
                      <Text style={[styles.finLabel, { color: theme.text.secondary }]}>
                        Digital Payment Fee
                      </Text>
                      <Text style={[styles.finVal, { color: theme.text.muted }]}>
                        +{formatNgnFromKobo(bookingFeeKobo)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={[styles.finTotalRow, { borderTopColor: theme.border.subtle }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={[styles.finTotalLabel, { color: theme.text.primary }]}>
                        Total paid
                      </Text>
                      <RyvvBadge
                        label={trip.paymentMethod === "CARD" ? "Paystack" : "Cash"}
                        tone="brand"
                      />
                    </View>
                    <Text style={[styles.finTotalVal, { color: theme.text.primary }]}>
                      {formatNgnFromKobo(riderTotalKobo)}
                    </Text>
                  </View>
                </>
              )}
            </View>

            {/* Remove From History (Rider) or Primary Action */}
            {perspective === "RIDER" && onRemoveFromHistory ? (
              <RyvvPressableScale
                scaleTo={0.97}
                disabled={removing}
                onPress={handleConfirmRemove}
                style={[
                  styles.removeHistoryBtn,
                  {
                    backgroundColor: theme.bg.surface,
                    borderColor: theme.border.subtle,
                    opacity: removing ? 0.5 : 1
                  }
                ]}
              >
                <Trash2 size={17} color={theme.semantic.dangerText} />
                <Text style={[styles.removeHistoryText, { color: theme.semantic.dangerText }]}>
                  {removing ? "Removing..." : "Remove from history"}
                </Text>
              </RyvvPressableScale>
            ) : onPrimaryAction && primaryActionLabel ? (
              <RyvvButton label={primaryActionLabel} onPress={onPrimaryAction} />
            ) : (
              <RyvvButton label="Done" onPress={onClose} />
            )}
          </ScrollView>
        </RyvvSwipeDownSheet>
      </View>
    </Modal>
  );
}

const CANCEL_REASONS = [
  "Driver is taking too long",
  "Changed my travel plans",
  "Entered wrong pickup location",
  "Driver asked to cancel",
  "Found another ride"
];

/**
 * Structured Cancellation Reason Picker Modal (gives Admin Ops clean cancellation analytics).
 */
export function RyvvCancelReasonModal({
  visible,
  busy,
  onSelectReason,
  onClose
}: {
  visible: boolean;
  busy?: boolean;
  onSelectReason: (reason: string) => void;
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();
  const [selected, setSelected] = useState(CANCEL_REASONS[0]!);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <RyvvSwipeDownSheet
          visible={visible}
          onClose={onClose}
          handleColor={theme.border.strong}
          style={[styles.ratingSheet, { backgroundColor: theme.bg.canvas }]}
        >
          <View style={styles.ratingHead}>
            <View>
              <Text style={[styles.eyebrow, { color: theme.semantic.dangerText }]}>
                CANCEL RIDE
              </Text>
              <Text style={[styles.sheetTitle, { color: theme.text.primary }]}>
                Why are you cancelling?
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <View style={{ gap: 8 }}>
            {CANCEL_REASONS.map((reason) => {
              const active = selected === reason;
              return (
                <RyvvPressableScale
                  key={reason}
                  scaleTo={0.98}
                  onPress={() => setSelected(reason)}
                  style={[
                    styles.reasonRow,
                    {
                      backgroundColor: active ? theme.bg.subtleTint : theme.bg.surface,
                      borderColor: active ? theme.border.brand : theme.border.subtle
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.reasonText,
                      { color: active ? theme.text.brandAccent : theme.text.primary }
                    ]}
                  >
                    {reason}
                  </Text>
                </RyvvPressableScale>
              );
            })}
          </View>

          <RyvvButton
            label="Confirm cancellation"
            variant="danger"
            loading={busy}
            onPress={() => onSelectReason(selected)}
          />
          <RyvvButton label="Keep my ride" variant="ghost" onPress={onClose} />
        </RyvvSwipeDownSheet>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(4, 8, 20, 0.62)",
    justifyContent: "flex-end"
  },
  dragZone: {
    paddingTop: 2,
    paddingBottom: 6
  },
  handleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  handle: { width: 42, height: 4, borderRadius: 2 },
  chatSheet: {
    height: "82%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    overflow: "hidden",
    maxWidth: 580,
    width: "100%",
    alignSelf: "center"
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12
  },
  chatHeaderIdentity: { flexDirection: "row", alignItems: "center", gap: 11, flex: 1, minWidth: 0 },
  chatAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center"
  },
  chatAvatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5
  },
  chatAvatarInitial: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  headerCallBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  privacyText: { fontSize: 12.5, fontWeight: "600", marginTop: 1 },
  safetyNoticeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  safetyShieldDot: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  safetyNoticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17.5,
    fontWeight: "500"
  },
  dateDividerText: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    marginVertical: 6
  },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1.2 },
  sheetTitle: { fontSize: 18.5, fontWeight: "800", letterSpacing: -0.3 },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  msgScroll: { flex: 1 },
  msgList: { padding: 16, gap: 10, flexGrow: 1 },
  emptyChatWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, gap: 6 },
  emptyChatTitle: { fontSize: 16, fontWeight: "800" },
  emptyChat: { textAlign: "center", fontSize: 13.5, lineHeight: 20 },
  bubble: { maxWidth: "82%", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { alignSelf: "flex-end", borderBottomRightRadius: 6 },
  bubbleOther: { alignSelf: "flex-start", borderBottomLeftRadius: 6, borderWidth: 1 },
  bubbleText: { fontSize: 14.5, lineHeight: 20, fontWeight: "500" },
  bubbleFootRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 5,
    marginTop: 4
  },
  autoTag: { fontSize: 10.5, fontWeight: "700" },
  bubbleTime: { fontSize: 10.5 },
  callBubble: {
    width: "76%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  callBubbleTitle: { fontSize: 14.5, fontWeight: "800" },
  callBubbleMetaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  callBubbleTime: { fontSize: 12, fontWeight: "600" },
  callBubbleIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center"
  },
  bottomTray: {
    flexShrink: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10
  },
  quickRow: { paddingHorizontal: 14, paddingBottom: 10, gap: 8, alignItems: "center" },
  quickChip: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 7
  },
  quickChipText: { fontSize: 12.5, fontWeight: "700" },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 22
  },
  chatInput: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 14.5
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center"
  },
  ratingSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingBottom: 30,
    gap: 14,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  detailSheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 24,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 12,
    gap: 8
  },
  detailDateTitle: { fontSize: 17, fontWeight: "900", letterSpacing: -0.3 },
  detailDateSub: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  detailScrollBody: { gap: 12, paddingBottom: 14 },
  miniMapBox: {
    borderRadius: 16,
    overflow: "hidden"
  },
  tierStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  tierHeading: { fontSize: 19, fontWeight: "900", letterSpacing: -0.3 },
  tierSub: { fontSize: 13, fontWeight: "600", marginTop: 1 },
  stopTimeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8
  },
  stopClockText: { fontSize: 12.5, fontWeight: "700", marginTop: 14 },
  metricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12
  },
  metricItem: { flexDirection: "row", alignItems: "center", gap: 9, flex: 1 },
  metricLabel: { fontSize: 11.5, fontWeight: "600" },
  metricVal: { fontSize: 15, fontWeight: "800", marginTop: 1 },
  driverDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  driverIdentityPress: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 },
  driverPhoto: { width: 48, height: 48, borderRadius: 24, borderWidth: 2 },
  driverPhotoFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center"
  },
  driverPhotoInitial: { color: "#FFFFFF", fontSize: 19, fontWeight: "900" },
  driverCardName: { fontSize: 16, fontWeight: "800" },
  driverCardVeh: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  driverCallCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  ratedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 11
  },
  ratedLabel: { fontSize: 14, fontWeight: "700" },
  rateLinkText: { fontSize: 14, fontWeight: "800" },
  quickActionsBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-start",
    paddingVertical: 16
  },
  quickActionCol: { alignItems: "center", gap: 7, width: 72 },
  quickActionCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center"
  },
  quickActionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 16
  },
  paidHeading: { fontSize: 16, fontWeight: "900", marginBottom: 2 },
  removeHistoryBtn: {
    minHeight: 50,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  removeHistoryText: { fontSize: 15, fontWeight: "800" },
  ratingHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  ratingIdentityRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 },
  ratingSub: { fontSize: 12.5, marginTop: 2 },
  starsBlock: { alignItems: "center", gap: 6, paddingVertical: 4 },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 14
  },
  starCaption: { fontSize: 13, fontWeight: "700" },
  tagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center"
  },
  tagPill: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8
  },
  tagText: { fontSize: 12.5, fontWeight: "700" },
  commentInput: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14
  },
  reasonRow: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  reasonText: { fontSize: 14.5, fontWeight: "700" },
  receiptCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 15
  },
  routeTimelineRow: { flexDirection: "row", gap: 12 },
  routeDotsCol: { alignItems: "center", paddingTop: 4, width: 14 },
  routeDotPickup: { width: 10, height: 10, borderRadius: 5, borderWidth: 3 },
  routeDotLine: { width: 2, flex: 1, minHeight: 24, marginVertical: 4 },
  routeDotDrop: { width: 10, height: 10, borderRadius: 2.5 },
  routeMicro: { fontSize: 10, fontWeight: "800", letterSpacing: 0.9 },
  routeAddrText: { fontSize: 14, fontWeight: "700", marginTop: 2, lineHeight: 19 },
  finRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  finLabel: { fontSize: 13.5, fontWeight: "600" },
  finVal: { fontSize: 13.5, fontWeight: "700" },
  finTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 2
  },
  finTotalLabel: { fontSize: 15, fontWeight: "800" },
  finTotalVal: { fontSize: 18, fontWeight: "900" }
});
