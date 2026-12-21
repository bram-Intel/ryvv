import { StyleSheet, Text, View } from "react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

export type RyvvBadgeTone = "brand" | "success" | "warning" | "danger" | "info" | "neutral";

export function RyvvBadge({ label, tone = "brand" }: { label: string; tone?: RyvvBadgeTone }) {
  const { theme } = useRyvvTheme();

  const palette =
    tone === "success"
      ? { bg: theme.semantic.successBg, fg: theme.semantic.successText, bd: theme.semantic.successBorder }
      : tone === "warning"
        ? { bg: theme.semantic.warningBg, fg: theme.semantic.warningText, bd: theme.semantic.warningBorder }
        : tone === "danger"
          ? { bg: theme.semantic.dangerBg, fg: theme.semantic.dangerText, bd: theme.semantic.dangerBorder }
          : tone === "info"
            ? { bg: theme.semantic.infoBg, fg: theme.semantic.infoText, bd: theme.semantic.infoBorder }
            : tone === "brand"
              ? { bg: theme.bg.subtleTint, fg: theme.text.brandAccent, bd: theme.border.brand }
              : { bg: theme.bg.surface, fg: theme.text.secondary, bd: theme.border.subtle };

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.bd }]}>
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: RYVV_RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3
  }
});
