import { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import {
  Camera,
  Car,
  ChevronRight,
  Clock,
  CreditCard,
  MessageSquare,
  ShieldCheck,
  Smile,
  Star,
  ThumbsUp,
  X
} from "lucide-react-native";
import type { DriverTrustProfile } from "../api/client";
import { useRyvvAuth } from "../auth/AuthProvider";
import { useRyvvTheme } from "../theme/ThemeProvider";
import { RyvvPressableScale, RyvvSkeleton } from "./RyvvMotion";

function formatTenure(memberSinceIso: string): { primary: string; subtitle: string } {
  const created = new Date(memberSinceIso).getTime();
  const diffDays = Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
  if (diffDays < 30) {
    return { primary: "New", subtitle: "on RYVV" };
  }
  const months = Math.floor(diffDays / 30);
  if (months < 12) {
    return { primary: `${months} mo${months === 1 ? "" : "s"}`, subtitle: "with RYVV" };
  }
  const years = Math.floor(months / 12);
  return { primary: `${years} yr${years === 1 ? "" : "s"}`, subtitle: "with RYVV" };
}

function VerificationIcon({ code, color }: { code: string; color: string }) {
  switch (code) {
    case "DRIVERS_LICENSE":
      return <CreditCard size={20} color={color} />;
    case "PHOTOCONTROL":
      return <Camera size={20} color={color} />;
    case "VEHICLE_REGISTRATION":
      return <Car size={20} color={color} />;
    default:
      return <ShieldCheck size={20} color={color} />;
  }
}

function ComplimentGlyph({ tag, color }: { tag: string; color: string }) {
  const lower = tag.toLowerCase();
  if (lower.includes("polite") || lower.includes("friendly")) {
    return <Smile size={22} color={color} />;
  }
  if (lower.includes("time") || lower.includes("quick") || lower.includes("arrived")) {
    return <Clock size={22} color={color} />;
  }
  if (lower.includes("clean") || lower.includes("ac") || lower.includes("neat")) {
    return <Car size={22} color={color} />;
  }
  if (lower.includes("safe")) {
    return <ShieldCheck size={22} color={color} />;
  }
  return <ThumbsUp size={22} color={color} />;
}

/**
 * Standalone "What RYVV verifies" explainer sheet (reused in Driver Trust Profile AND Safety Center).
 */
export function RyvvVerificationExplainerModal({
  visible,
  verifications,
  onClose
}: {
  visible: boolean;
  verifications?: DriverTrustProfile["verifications"];
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();
  const items =
    verifications && verifications.length > 0
      ? verifications
      : [
          {
            code: "DRIVERS_LICENSE",
            title: "Driver's licence",
            description: "Document must be valid and meet RYVV Lagos driving experience standards.",
            verified: true
          },
          {
            code: "PHOTOCONTROL",
            title: "Identity & photocontrol",
            description:
              "Drivers submit verified photos of themselves and their vehicle from registration.",
            verified: true
          },
          {
            code: "VEHICLE_REGISTRATION",
            title: "Vehicle registration certificate",
            description: "Vehicle ownership, plate, and roadworthiness must meet RYVV safety standards.",
            verified: true
          },
          {
            code: "INSURANCE_AND_LAGOS",
            title: "Insurance & Lagos compliance",
            description: "Active motor insurance and Lagos state e-hailing compliance checked by Ops.",
            verified: true
          }
        ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.explainerSheet,
            { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
          </View>

          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: theme.text.brandAccent }]}>
                RYVV SAFETY STANDARD
              </Text>
              <Text style={[styles.explainerTitle, { color: theme.text.primary }]}>
                What we verify
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close verification details"
              style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
            >
              <X size={18} color={theme.text.primary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 14, paddingBottom: 14 }}
          >
            {items.map((item) => (
              <View
                key={item.code}
                style={[
                  styles.verifyDetailRow,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <View
                  style={[
                    styles.verifyIconBox,
                    {
                      backgroundColor: item.verified
                        ? theme.bg.subtleTint
                        : theme.bg.canvas,
                      borderColor: item.verified ? theme.border.brand : theme.border.subtle
                    }
                  ]}
                >
                  <VerificationIcon
                    code={item.code}
                    color={item.verified ? theme.brand.velocitySky : theme.text.muted}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.verifyTitleRow}>
                    <Text style={[styles.verifyItemTitle, { color: theme.text.primary }]}>
                      {item.title}
                    </Text>
                    {item.verified ? (
                      <View
                        style={[
                          styles.verifiedPill,
                          { backgroundColor: theme.semantic.successBg }
                        ]}
                      >
                        <Text
                          style={[
                            styles.verifiedPillText,
                            { color: theme.semantic.successText }
                          ]}
                        >
                          Verified
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.verifyItemDesc, { color: theme.text.muted }]}>
                    {item.description}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Interactive Driver Trust Profile Sheet (tap any driver on Offer, Active Trip, or Trip History).
 * Fetches real verified KYC status, completed rides, compliments, and rider reviews from Postgres.
 */
export function RyvvDriverTrustSheet({
  visible,
  driverId,
  fallbackName,
  fallbackAvatarUrl,
  onClose
}: {
  visible: boolean;
  driverId: string | null;
  fallbackName?: string;
  fallbackAvatarUrl?: string | null;
  onClose: () => void;
}) {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();
  const [profile, setProfile] = useState<DriverTrustProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  useEffect(() => {
    if (!visible || !driverId) return;
    let active = true;
    setLoading(true);
    void api
      .getDriverTrustProfile(driverId)
      .then((res) => {
        if (active) setProfile(res);
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, driverId, visible]);

  const displayName = profile?.fullName ?? fallbackName ?? "RYVV Driver";
  const avatarUrl = profile?.avatarUrl ?? fallbackAvatarUrl ?? null;
  const tenure = profile ? formatTenure(profile.memberSinceIso) : { primary: "New", subtitle: "on RYVV" };
  const ratingText =
    profile && profile.ratingCount > 0 ? profile.ratingAvg.toFixed(1) : "New";
  const verifiedCount =
    profile?.verifications.filter((v) => v.verified).length ?? 0;

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View
            style={[
              styles.profileSheet,
              { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
            ]}
          >
            <View style={styles.handleRow}>
              <View style={[styles.handle, { backgroundColor: theme.border.strong }]} />
            </View>

            <View style={styles.closeTopRightWrap}>
              <Pressable
                onPress={onClose}
                accessibilityLabel="Close driver profile"
                style={[styles.closeCircle, { backgroundColor: theme.bg.surface }]}
              >
                <X size={18} color={theme.text.primary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {/* Identity Hero */}
              <View style={styles.identityHero}>
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={[styles.bigAvatarImg, { borderColor: theme.brand.velocitySky }]}
                  />
                ) : (
                  <View style={[styles.bigAvatar, { backgroundColor: theme.brand.primary }]}>
                    <Text style={styles.bigAvatarInitial}>
                      {displayName.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text style={[styles.driverName, { color: theme.text.primary }]}>
                  {displayName}
                </Text>
                {profile ? (
                  <Text style={[styles.vehLine, { color: theme.text.muted }]}>
                    {profile.vehicleSummary}
                    {profile.plateNumber ? ` · ${profile.plateNumber}` : ""}
                  </Text>
                ) : null}
              </View>

              {/* 3-Column Real Stats */}
              {loading && !profile ? (
                <View style={styles.statsRow}>
                  <RyvvSkeleton width={76} height={46} borderRadius={12} />
                  <RyvvSkeleton width={76} height={46} borderRadius={12} />
                  <RyvvSkeleton width={76} height={46} borderRadius={12} />
                </View>
              ) : (
                <View style={styles.statsRow}>
                  <View style={styles.statCell}>
                    <Text style={[styles.statVal, { color: theme.text.primary }]}>
                      {profile?.completedTripsCount ?? 0}
                    </Text>
                    <Text style={[styles.statSub, { color: theme.text.muted }]}>rides</Text>
                  </View>
                  <View style={[styles.statDivider, { backgroundColor: theme.border.subtle }]} />
                  <View style={styles.statCell}>
                    <Text style={[styles.statVal, { color: theme.text.primary }]}>
                      {tenure.primary}
                    </Text>
                    <Text style={[styles.statSub, { color: theme.text.muted }]}>
                      {tenure.subtitle}
                    </Text>
                  </View>
                  <View style={[styles.statDivider, { backgroundColor: theme.border.subtle }]} />
                  <View style={styles.statCell}>
                    <View style={styles.ratingInline}>
                      <Text style={[styles.statVal, { color: theme.text.primary }]}>
                        {ratingText}
                      </Text>
                      {ratingText !== "New" ? (
                        <Star
                          size={16}
                          color={theme.brand.velocitySky}
                          fill={theme.brand.velocitySky}
                        />
                      ) : null}
                    </View>
                    <Text style={[styles.statSub, { color: theme.text.muted }]}>
                      {profile && profile.ratingCount > 0
                        ? `${profile.ratingCount} rating${profile.ratingCount === 1 ? "" : "s"}`
                        : "rating"}
                    </Text>
                  </View>
                </View>
              )}

              {/* Interactive Completed Verifications Banner */}
              <RyvvPressableScale
                scaleTo={0.98}
                onPress={() => setVerifyOpen(true)}
                style={[
                  styles.verifyBanner,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.brand }
                ]}
              >
                <View
                  style={[styles.verifyShieldBadge, { backgroundColor: theme.bg.subtleTint }]}
                >
                  <ShieldCheck size={20} color={theme.brand.velocitySky} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.verifyBannerTitle, { color: theme.text.primary }]}>
                    Completed verifications
                  </Text>
                  <Text style={[styles.verifyBannerSub, { color: theme.text.muted }]}>
                    {verifiedCount > 0
                      ? `${verifiedCount} Lagos safety checks verified`
                      : "Tap to view RYVV safety checks"}
                  </Text>
                </View>
                <ChevronRight size={18} color={theme.text.brandAccent} />
              </RyvvPressableScale>

              {/* Compliments Section */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
                  Compliments
                </Text>
                {profile && profile.compliments.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.complimentsRow}
                  >
                    {profile.compliments.map((c) => (
                      <View key={c.tag} style={styles.complimentItem}>
                        <View
                          style={[
                            styles.complimentCircle,
                            {
                              backgroundColor: theme.bg.subtleTint,
                              borderColor: theme.border.brand
                            }
                          ]}
                        >
                          <ComplimentGlyph tag={c.tag} color={theme.brand.velocitySky} />
                          <View
                            style={[
                              styles.countBadge,
                              {
                                backgroundColor: theme.brand.primary,
                                borderColor: theme.bg.surface
                              }
                            ]}
                          >
                            <Text style={styles.countBadgeText}>{c.count}</Text>
                          </View>
                        </View>
                        <Text
                          style={[styles.complimentLabel, { color: theme.text.secondary }]}
                          numberOfLines={2}
                        >
                          {c.tag}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={[styles.emptyHint, { color: theme.text.muted }]}>
                    Rider compliments from completed trips appear here automatically.
                  </Text>
                )}
              </View>

              {/* Top Reviews Section */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
                  Top reviews
                </Text>
                {profile && profile.recentReviews.length > 0 ? (
                  <View style={{ gap: 10 }}>
                    {profile.recentReviews.map((rev) => (
                      <View
                        key={rev.id}
                        style={[
                          styles.reviewCard,
                          { backgroundColor: theme.bg.canvas, borderColor: theme.border.subtle }
                        ]}
                      >
                        <View style={styles.reviewHead}>
                          <View style={{ flexDirection: "row", gap: 3 }}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                size={13}
                                color={n <= rev.stars ? theme.brand.velocitySky : theme.border.strong}
                                fill={n <= rev.stars ? theme.brand.velocitySky : "transparent"}
                              />
                            ))}
                          </View>
                          <Text style={[styles.reviewDate, { color: theme.text.muted }]}>
                            {new Date(rev.createdAtIso).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short"
                            })}
                          </Text>
                        </View>
                        <Text style={[styles.reviewBody, { color: theme.text.primary }]}>
                          &ldquo;{rev.comment}&rdquo;
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyReviewsBox}>
                    <MessageSquare size={26} color={theme.text.muted} />
                    <Text style={[styles.emptyHint, { color: theme.text.muted, textAlign: "center" }]}>
                      Driver doesn&apos;t have written reviews yet
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <RyvvVerificationExplainerModal
        visible={verifyOpen}
        verifications={profile?.verifications}
        onClose={() => setVerifyOpen(false)}
      />
    </>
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
  profileSheet: {
    maxHeight: "86%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingBottom: 26,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  explainerSheet: {
    maxHeight: "76%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 14,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  closeTopRightWrap: {
    position: "absolute",
    top: 16,
    right: 16,
    zIndex: 10
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  scrollContent: {
    paddingTop: 10,
    paddingBottom: 14,
    gap: 14
  },
  identityHero: {
    alignItems: "center",
    gap: 6
  },
  bigAvatar: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: "center",
    justifyContent: "center"
  },
  bigAvatarImg: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2.5
  },
  bigAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "900"
  },
  driverName: {
    fontSize: 23,
    fontWeight: "900",
    letterSpacing: -0.4,
    marginTop: 2
  },
  vehLine: {
    fontSize: 13,
    fontWeight: "600"
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 10
  },
  statCell: {
    alignItems: "center",
    gap: 2,
    minWidth: 84
  },
  statVal: {
    fontSize: 21,
    fontWeight: "900",
    letterSpacing: -0.4
  },
  statSub: {
    fontSize: 12.5,
    fontWeight: "600"
  },
  statDivider: {
    width: 1,
    height: 30
  },
  ratingInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  verifyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14
  },
  verifyShieldBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  verifyBannerTitle: {
    fontSize: 15,
    fontWeight: "800"
  },
  verifyBannerSub: {
    fontSize: 12.5,
    marginTop: 1
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.2
  },
  complimentsRow: {
    gap: 14,
    paddingVertical: 4
  },
  complimentItem: {
    alignItems: "center",
    width: 82,
    gap: 8
  },
  complimentCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  countBadge: {
    position: "absolute",
    top: -3,
    right: -4,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4
  },
  countBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900"
  },
  complimentLabel: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 16
  },
  emptyReviewsBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 18,
    gap: 8
  },
  emptyHint: {
    fontSize: 13,
    lineHeight: 19
  },
  reviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 6
  },
  reviewHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  reviewDate: {
    fontSize: 11.5,
    fontWeight: "600"
  },
  reviewBody: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "500"
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.2
  },
  explainerTitle: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.4,
    marginTop: 2
  },
  verifyDetailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14
  },
  verifyIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  verifyTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  verifyItemTitle: {
    fontSize: 15,
    fontWeight: "800",
    flex: 1
  },
  verifyItemDesc: {
    fontSize: 13,
    lineHeight: 18.5
  },
  verifiedPill: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  verifiedPillText: {
    fontSize: 11,
    fontWeight: "800"
  }
});
