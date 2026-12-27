import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { Send, Star, X } from "lucide-react-native";
import type { TripChatMessagePayload } from "@ryvv/shared";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvButton } from "./RyvvButton";
import { RyvvPressableScale, RyvvValuePop } from "./RyvvMotion";

const RIDER_QUICK_REPLIES = [
  "I'm at the gate",
  "Wearing a blue shirt",
  "Coming out in 1 min",
  "Please call when outside"
];

const DRIVER_QUICK_REPLIES = [
  "I'm 2 mins away",
  "Arrived at pickup point",
  "Stuck in light traffic",
  "Please confirm landmark"
];

/**
 * Real-Time In-Trip Masked Chat Modal (shared between Rider & Driver apps).
 * Syncs history via REST and streams live messages over Socket.IO without exposing phone numbers.
 */
export function RyvvTripChatModal({
  visible,
  tripId,
  counterpartyName,
  role,
  onClose
}: {
  visible: boolean;
  tripId: string | null;
  counterpartyName: string;
  role: "RIDER" | "DRIVER";
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();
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
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      if (!textOverride) setDraft("");
    } catch {
      // ignore transient network drop
    } finally {
      setSending(false);
    }
  };

  const quickReplies = role === "DRIVER" ? DRIVER_QUICK_REPLIES : RIDER_QUICK_REPLIES;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <View style={[styles.chatSheet, { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }]}>
          <View style={[styles.sheetHeader, { borderBottomColor: theme.border.subtle }]}>
            <View>
              <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                IN-TRIP MASKED CHAT
              </Text>
              <Text style={[styles.sheetTitle, { color: theme.text.primary }]}>
                {counterpartyName}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              accessibilityLabel="Close chat"
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.msgList}
            showsVerticalScrollIndicator={false}
          >
            {messages.length === 0 ? (
              <Text style={[styles.emptyChat, { color: theme.text.muted }]}>
                Coordinate pickup safely here — your phone number stays private.
              </Text>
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
                            { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickRow}
          >
            {quickReplies.map((q) => (
              <RyvvPressableScale
                key={q}
                scaleTo={0.95}
                onPress={() => void handleSend(q)}
                style={[
                  styles.quickChip,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Text style={[styles.quickChipText, { color: theme.text.primary }]}>{q}</Text>
              </RyvvPressableScale>
            ))}
          </ScrollView>

          <View style={[styles.composerRow, { borderTopColor: theme.border.subtle }]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a message..."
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
                  opacity: !draft.trim() || sending ? 0.45 : 1
                }
              ]}
            >
              <Send size={17} color="#FFFFFF" />
            </RyvvPressableScale>
          </View>
        </View>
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
  fareLabel,
  onDone
}: {
  visible: boolean;
  tripId: string | null;
  subjectName: string;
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

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <View style={[styles.ratingSheet, { backgroundColor: theme.bg.canvas }]}>
          <View style={styles.ratingHead}>
            <View>
              <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>TRIP COMPLETED</Text>
              <Text style={[styles.sheetTitle, { color: theme.text.primary }]}>
                Rate {subjectName}
              </Text>
              {fareLabel ? (
                <Text style={[styles.ratingSub, { color: theme.text.muted }]}>
                  Final fare {fareLabel} · Receipt sent if email on file
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={onDone}
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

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
        </View>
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
        <View style={[styles.ratingSheet, { backgroundColor: theme.bg.canvas }]}>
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
        </View>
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
  chatSheet: {
    height: "72%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    overflow: "hidden"
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 1.2 },
  sheetTitle: { fontSize: 19, fontWeight: "800", marginTop: 2 },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center"
  },
  msgList: { padding: 16, gap: 10, flexGrow: 1 },
  emptyChat: { textAlign: "center", fontSize: 13.5, marginTop: 32, lineHeight: 20 },
  bubble: { maxWidth: "80%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleMine: { alignSelf: "flex-end", borderBottomRightRadius: 5 },
  bubbleOther: { alignSelf: "flex-start", borderBottomLeftRadius: 5, borderWidth: 1 },
  bubbleText: { fontSize: 14.5, lineHeight: 20, fontWeight: "500" },
  bubbleTime: { fontSize: 10.5, marginTop: 4, alignSelf: "flex-end" },
  quickRow: { paddingHorizontal: 14, paddingBottom: 10, gap: 8 },
  quickChip: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  quickChipText: { fontSize: 12.5, fontWeight: "600" },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    paddingBottom: 22,
    borderTopWidth: StyleSheet.hairlineWidth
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
    padding: 20,
    paddingBottom: 32,
    gap: 16
  },
  ratingHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  ratingSub: { fontSize: 12.5, marginTop: 3 },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 14,
    paddingVertical: 6
  },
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
  reasonText: { fontSize: 14.5, fontWeight: "700" }
});
