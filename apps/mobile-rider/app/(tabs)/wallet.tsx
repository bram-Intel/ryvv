import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ExternalLink, RefreshCw, ShieldCheck } from "lucide-react-native";
import { formatNgnFromKobo } from "@ryvv/shared";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import {
  RyvvButton,
  RyvvCard,
  useRyvvAuth,
  useRyvvTheme,
  type FinanceMeResponse
} from "@ryvv/mobile-core";

const TOPUP_PRESETS_KOBO = [200_000, 500_000, 1_000_000, 2_000_000] as const;

export default function RiderWalletScreen() {
  const { theme } = useRyvvTheme();
  const { api } = useRyvvAuth();

  const [finance, setFinance] = useState<FinanceMeResponse | null>(null);
  const [selectedKobo, setSelectedKobo] = useState<number>(500_000);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getFinanceSummary();
      setFinance(res);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const handleTopup = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.initializeWalletTopup(selectedKobo);
      if (res.transaction.authorizationUrl) {
        setMessage(
          `Paystack checkout initialized (Ref: ${res.transaction.reference}). Complete payment to credit your wallet immediately.`
        );
        await Linking.openURL(res.transaction.authorizationUrl).catch(() => undefined);
      }
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg.canvas }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Text style={[styles.title, { color: theme.text.primary }]}>RYVV Wallet</Text>
          <Pressable
            onPress={() => void loadFinance()}
            accessibilityLabel="Refresh wallet balance"
            style={[
              styles.refreshBtn,
              { backgroundColor: theme.bg.surface, borderColor: theme.border.subtle }
            ]}
          >
            <RefreshCw size={16} color={theme.text.secondary} />
          </Pressable>
        </View>

        <RyvvCard elevated brandBorder style={styles.balanceCard}>
          <Text style={[styles.eyebrow, { color: theme.text.muted }]}>AVAILABLE WALLET BALANCE</Text>
          <Text style={[styles.balanceValue, { color: theme.text.primary }]}>
            {formatNgnFromKobo(finance?.walletBalanceKobo ?? 0)}
          </Text>
          <View style={styles.perkRow}>
            <ShieldCheck size={15} color={theme.semantic.successText} />
            <Text style={[styles.perkText, { color: theme.text.secondary }]}>
              Protected by Trip Escrow — cancelled trips refund in 1ms with zero Nigerian bank card-hold delays.
            </Text>
          </View>
        </RyvvCard>

        <RyvvCard style={styles.topupCard}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
            Fund via Paystack (Card / Transfer / USSD)
          </Text>
          <View style={styles.presetGrid}>
            {TOPUP_PRESETS_KOBO.map((kobo) => {
              const active = selectedKobo === kobo;
              return (
                <Pressable
                  key={kobo}
                  onPress={() => setSelectedKobo(kobo)}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? theme.brand.primary : theme.bg.canvas,
                      borderColor: active ? theme.brand.primary : theme.border.strong
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      { color: active ? theme.text.onBrand : theme.text.primary }
                    ]}
                  >
                    {formatNgnFromKobo(kobo)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {message ? (
            <Text style={[styles.statusMsg, { color: theme.text.brandAccent }]}>{message}</Text>
          ) : null}

          <RyvvButton
            label={`Top Up ${formatNgnFromKobo(selectedKobo)}`}
            loading={loading}
            onPress={() => void handleTopup()}
            rightIcon={<ExternalLink size={15} color={theme.text.onBrand} />}
          />
        </RyvvCard>

        <View style={styles.historyBlock}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>Recent Activity</Text>
          {(finance?.recentEntries ?? []).length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.text.muted }]}>
              No wallet ledger entries yet. Cash trips do not require a wallet balance.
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
    gap: 16,
    maxWidth: 560,
    width: "100%",
    alignSelf: "center"
  },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  balanceCard: { borderRadius: RYVV_RADII.container, gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  balanceValue: { fontSize: 34, fontWeight: "900", letterSpacing: -0.8 },
  perkRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 4 },
  perkText: { flex: 1, fontSize: 12, lineHeight: 17 },
  topupCard: { gap: 14 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetChip: {
    flex: 1,
    minWidth: "45%",
    minHeight: 44,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  presetText: { fontSize: 14, fontWeight: "800" },
  statusMsg: { fontSize: 12, fontWeight: "600", lineHeight: 18 },
  historyBlock: { gap: 8 },
  emptyText: { fontSize: 13, lineHeight: 19 },
  entryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10
  },
  entryType: { fontSize: 13, fontWeight: "700" },
  entryDesc: { fontSize: 12, marginTop: 2 },
  entryAmt: { fontSize: 14, fontWeight: "800" }
});
