import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle
} from "react-native";
import { Lock, Send, Star, X } from "lucide-react-native";
import {
  formatCommissionPercent,
  formatNgnFromKobo,
  type TripChatMessagePayload
} from "@ryvv/shared";
import type { TripRecord } from "../api/client";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvBadge } from "./RyvvBadge";
import { RyvvButton } from "./RyvvButton";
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

/**
 * Interactive swipe-down-to-dismiss bottom sheet container for all RYVV modals.
 * Dragging the top handle/header downward follows the finger at 60fps and dismisses smoothly.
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
 * Syncs history via REST and streams live messages over Socket.IO with private number protection.
 */
export function RyvvTripChatModal({
  visible,
  tripId,
  counterpartyName,
  counterpartyAvatarUrl,
  role,
  onClose
}: {
  visible: boolean;
  tripId: string | null;
  counterpartyName: string;
  counterpartyAvatarUrl?: string | null;
  role: "RIDER" | "DRIVER";
  onClose: () => void;
}) {
  const { theme, isDark } = useRyvvTheme();
  const { api, socket, session } = useRyvvAuth();
  const [messages, setMessages] = useState<TripChatMessagePayload[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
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
          {/* Counterparty Identity Header */}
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
                <View style={styles.privacyRow}>
                  <Lock size={11} color={theme.semantic.successText} />
                  <Text style={[styles.privacyText, { color: theme.text.muted }]}>
                    Private · Phone number protected
                  </Text>
                </View>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              accessibilityLabel="Close messages"
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          {/* Messages Viewport (flex: 1 so quick replies never float in mid-air!) */}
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
              messages.map((m) => {
                const mine = m.senderUserId === session?.user.id;
                return (
                  <View
                    key={m.id}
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
                    <Text
                      style={[
                        styles.bubbleTime,
                        { color: mine ? "rgba(255,255,255,0.72)" : theme.text.muted }
                      ]}
                    >
                      {new Date(m.createdAtIso).toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit"
                      })}
                    </Text>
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
                placeholder="Type a message..."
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

const RATING_TAGS = ["Clean car", "Safe driving", "Polite", "Great AC", "Smooth route", "On time"];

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
 * Itemized Trip Receipt Bottom Sheet (tap any past trip in Driver Earnings or Rider Activity).
 */
export function RyvvTripReceiptModal({
  trip,
  perspective,
  onClose,
  onPrimaryAction,
  primaryActionLabel
}: {
  trip: TripRecord | null;
  perspective: "DRIVER" | "RIDER";
  onClose: () => void;
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
}) {
  const { theme } = useRyvvTheme();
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
  const dateStr = new Date(trip.createdAt).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });

  const statusLabel =
    trip.status === "COMPLETED"
      ? "Completed"
      : trip.status === "CANCELLED_BY_RIDER"
        ? "Cancelled by rider"
        : trip.status === "CANCELLED_BY_DRIVER"
          ? "Cancelled by driver"
          : trip.status.replace(/_/g, " ");

  return (
    <Modal visible={Boolean(trip)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <RyvvSwipeDownSheet
          visible={Boolean(trip)}
          onClose={onClose}
          handleColor={theme.border.strong}
          style={[styles.ratingSheet, { backgroundColor: theme.bg.canvas }]}
        >
          <View style={styles.ratingHead}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <RyvvBadge
                  label={statusLabel}
                  tone={cancelled ? "danger" : trip.status === "COMPLETED" ? "success" : "brand"}
                />
                <Text style={[styles.receiptRef, { color: theme.text.muted }]}>
                  #{trip.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
              <Text style={[styles.sheetTitle, { color: theme.text.primary }]}>Trip Receipt</Text>
              <Text style={[styles.ratingSub, { color: theme.text.muted }]}>
                {dateStr} · {distKm} km ·{" "}
                {trip.paymentMethod === "CARD" ? "Paystack Digital" : "Cash / Transfer"}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              accessibilityLabel="Close receipt"
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          {/* Route Timeline Card */}
          <View
            style={[
              styles.receiptCard,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.routeTimelineRow}>
              <View style={styles.routeDotsCol}>
                <View style={[styles.routeDotPickup, { borderColor: theme.brand.velocitySky }]} />
                <View style={[styles.routeDotLine, { backgroundColor: theme.border.strong }]} />
                <View style={[styles.routeDotDrop, { backgroundColor: theme.text.primary }]} />
              </View>
              <View style={{ flex: 1, gap: 12 }}>
                <View>
                  <Text style={[styles.routeMicro, { color: theme.text.muted }]}>PICKUP</Text>
                  <Text style={[styles.routeAddrText, { color: theme.text.primary }]}>
                    {trip.pickupAddress}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.routeMicro, { color: theme.text.muted }]}>DESTINATION</Text>
                  <Text style={[styles.routeAddrText, { color: theme.text.primary }]}>
                    {trip.dropoffAddress}
                  </Text>
                </View>
              </View>
            </View>
          </View>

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
                <View style={styles.finRow}>
                  <Text style={[styles.finLabel, { color: theme.text.secondary }]}>Agreed Fare</Text>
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
                  <Text style={[styles.finTotalLabel, { color: theme.text.primary }]}>
                    Total Paid
                  </Text>
                  <Text style={[styles.finTotalVal, { color: theme.text.primary }]}>
                    {formatNgnFromKobo(riderTotalKobo)}
                  </Text>
                </View>
              </>
            )}
          </View>

          {onPrimaryAction && primaryActionLabel ? (
            <RyvvButton label={primaryActionLabel} onPress={onPrimaryAction} />
          ) : (
            <RyvvButton label="Done" onPress={onClose} />
          )}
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
    height: "78%",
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
  privacyRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  privacyText: { fontSize: 12, fontWeight: "600" },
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
  bubble: { maxWidth: "80%", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { alignSelf: "flex-end", borderBottomRightRadius: 6 },
  bubbleOther: { alignSelf: "flex-start", borderBottomLeftRadius: 6, borderWidth: 1 },
  bubbleText: { fontSize: 14.5, lineHeight: 20, fontWeight: "500" },
  bubbleTime: { fontSize: 10.5, marginTop: 4, alignSelf: "flex-end" },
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
  receiptRef: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.6 },
  receiptCard: {
    borderRadius: 18,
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
