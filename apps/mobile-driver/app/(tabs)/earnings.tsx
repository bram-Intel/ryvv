import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react-native";
import { formatNgnFromKobo } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvBadge,
  RyvvButton,
  RyvvCard,
  useRyvvAuth,
  useRyvvTheme,
  type FinanceMeResponse
} from "@ryvv/mobile-core";

export default function DriverEarningsScreen() {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();

  const [finance, setFinance] = useState<FinanceMeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getFinanceSummary();
      setFinance(res);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const driverFin = finance?.driver;
  const owedKobo = driverFin?.commissionOwedKobo ?? 0;
  const ceilingKobo = driverFin?.debtCeilingKobo ?? 1_000_000;
  const ratioPct = Math.min(100, Math.round((owedKobo / Math.max(1, ceilingKobo)) * 100));

  const handleSettleCommission = async () => {
    setLoading(true);
    setMsg(null);
    try {
      const res = await api.initializeCommissionSettlement();
      if (res.transaction.authorizationUrl) {
        setMsg(
          `Paystack settlement initialized (Ref: ${res.transaction.reference}). Completing payment unlocks dispatch immediately.`
        );
        await Linking.openURL(res.transaction.authorizationUrl).catch(() => undefined);
      }
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Text style={[styles.title, { color: theme.text.primary }]}>Earnings & Commission</Text>
          <Pressable
            onPress={() => void loadFinance()}
            accessibilityLabel="Refresh earnings"
            style={[
              styles.iconBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <RefreshCw size={16} color={theme.text.secondary} />
          </Pressable>
        </View>

        <RyvvCard elevated brandBorder style={styles.heroCard}>
          <Text style={[styles.eyebrow, { color: theme.text.muted }]}>
            WALLET EARNINGS BALANCE
          </Text>
          <Text style={[styles.bigAmount, { color: theme.text.primary }]}>
            {formatNgnFromKobo(driverFin?.earningsBalanceKobo ?? 0)}
          </Text>
          <Text style={[styles.subNote, { color: theme.text.secondary }]}>
            Net payout from RYVV Wallet trips (cash fares are collected directly from riders).
          </Text>
        </RyvvCard>

        {/* Cash Commission & Lagos Levy Debt Ceiling Tracker */}
        <RyvvCard elevated style={styles.debtCard}>
          <View style={styles.debtHeader}>
            <View>
              <Text style={[styles.eyebrow, { color: theme.text.muted }]}>
                CASH COMMISSION &amp; LEVY OWED
              </Text>
              <Text style={[styles.debtValue, { color: theme.text.primary }]}>
                {formatNgnFromKobo(owedKobo)}
              </Text>
            </View>
            <RyvvBadge
              label={driverFin?.dispatchBlockedByDebt ? "DISPATCH BLOCKED" : `${ratioPct}% of limit`}
              tone={
                driverFin?.dispatchBlockedByDebt
                  ? "danger"
                  : ratioPct >= 75
                    ? "warning"
                    : "success"
              }
            />
          </View>

          <View style={[styles.barTrack, { backgroundColor: theme.bg.canvas }]}>
            <View
              style={[
                styles.barFill,
                {
                  width: `${ratioPct}%`,
                  backgroundColor:
                    driverFin?.dispatchBlockedByDebt
                      ? theme.semantic.dangerText
                      : ratioPct >= 75
                        ? theme.semantic.warningText
                        : theme.brand.primary
                }
              ]}
            />
          </View>

          <Text style={[styles.subNote, { color: theme.text.muted }]}>
            Cash-trip debt ceiling: {formatNgnFromKobo(ceilingKobo)}. Includes Lagos ₦20 flat road
            levy per completed Lagos trip.
          </Text>

          {driverFin?.dispatchBlockedByDebt ? (
            <View
              style={[
                styles.alertBox,
                {
                  backgroundColor: theme.semantic.dangerBg,
                  borderColor: theme.semantic.dangerBorder
                }
              ]}
            >
              <AlertTriangle size={16} color={theme.semantic.dangerText} />
              <Text style={[styles.alertText, { color: theme.semantic.dangerText }]}>
                Settle your balance via Paystack to unlock online dispatch immediately.
              </Text>
            </View>
          ) : null}

          {msg ? <Text style={[styles.msgText, { color: theme.text.brandAccent }]}>{msg}</Text> : null}

          <RyvvButton
            label={
              owedKobo > 0
                ? `Settle ${formatNgnFromKobo(owedKobo)} via Paystack`
                : "All Commission Cleared"
            }
            disabled={owedKobo <= 0}
            loading={loading}
            onPress={() => void handleSettleCommission()}
            rightIcon={owedKobo > 0 ? <ExternalLink size={15} color={theme.text.onBrand} /> : undefined}
          />
        </RyvvCard>

        <View style={styles.historyBlock}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>Ledger Statement</Text>
          {(finance?.recentEntries ?? []).length === 0 ? (
            <Text style={[styles.subNote, { color: theme.text.muted }]}>
              Completed trip earnings and commission accruals appear here automatically.
            </Text>
          ) : (
            (finance?.recentEntries ?? []).map((entry) => {
              const positive = entry.amountKobo >= 0;
              return (
                <View
                  key={entry.id}
                  style={[styles.entryRow, { borderBottomColor: theme.border.subtle }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryType, { color: theme.text.primary }]}>
                      {entry.entryType.replace(/_/g, " ")}
                    </Text>
                    <Text style={[styles.entryDesc, { color: theme.text.muted }]} numberOfLines={1}>
                      {entry.description ?? new Date(entry.createdAt).toLocaleString()}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.entryAmt,
                      {
                        color: positive
                          ? theme.semantic.successText
                          : theme.semantic.dangerText
                      }
                    ]}
                  >
                    {positive ? "+" : "-"}
                    {formatNgnFromKobo(Math.abs(entry.amountKobo))}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: 16,
    gap: 14,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  heroCard: { borderRadius: RYVV_RADII.container, gap: 6 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  bigAmount: { fontSize: 34, fontWeight: "900", letterSpacing: -0.8 },
  subNote: { fontSize: 12, lineHeight: 18 },
  debtCard: { borderRadius: RYVV_RADII.container, gap: 12 },
  debtHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  debtValue: { fontSize: 24, fontWeight: "900", marginTop: 2 },
  barTrack: { height: 10, borderRadius: 6, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 6 },
  alertBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: RYVV_RADII.input,
    padding: 10
  },
  alertText: { flex: 1, fontSize: 12, fontWeight: "700" },
  msgText: { fontSize: 12, fontWeight: "600", lineHeight: 18 },
  historyBlock: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  entryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10
  },
  entryType: { fontSize: 13, fontWeight: "700" },
  entryDesc: { fontSize: 12, marginTop: 2 },
  entryAmt: { fontSize: 14, fontWeight: "800" }
});
