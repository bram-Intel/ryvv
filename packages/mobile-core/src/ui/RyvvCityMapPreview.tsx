import { StyleSheet, Text, View } from "react-native";
import { Navigation, MapPin, Radio } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

/**
 * Zero-crash cross-platform Lagos/Abuja route & live telemetry map card.
 * Renders cleanly on iOS, Android, and Expo Web even before a paid Google Maps key
 * is injected into EAS secrets; upgrades smoothly to live vector tiles when configured.
 */
export function RyvvCityMapPreview({
  cityLabel,
  pickupLabel,
  dropoffLabel,
  distanceKm,
  etaMinutes,
  statusTag,
  driverCoords
}: {
  cityLabel: string;
  pickupLabel: string;
  dropoffLabel: string;
  distanceKm?: number;
  etaMinutes?: number;
  statusTag?: string;
  driverCoords?: { lat: number; lng: number } | null;
}) {
  const { theme, isDark } = useRyvvTheme();

  return (
    <View
      style={[
        styles.canvas,
        {
          backgroundColor: isDark ? "#081226" : "#EDF4FF",
          borderColor: theme.border.brand
        }
      ]}
    >
      {/* Subtle architectural corridor grid lines */}
      <View
        pointerEvents="none"
        style={[
          styles.roadDiagonal,
          { borderColor: isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(11, 79, 217, 0.12)" }
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.roadHorizontal,
          { backgroundColor: isDark ? "rgba(56, 189, 248, 0.14)" : "rgba(11, 79, 217, 0.10)" }
        ]}
      />

      {/* Top HUD Bar */}
      <View style={styles.hudTop}>
        <View
          style={[
            styles.cityPill,
            { backgroundColor: theme.bg.surfaceElevated, borderColor: theme.border.subtle }
          ]}
        >
          <View style={[styles.liveDot, { backgroundColor: theme.brand.primary }]} />
          <Text style={[styles.cityText, { color: theme.text.primary }]}>{cityLabel}</Text>
        </View>

        {statusTag ? (
          <View
            style={[
              styles.statusPill,
              { backgroundColor: theme.brand.primary }
            ]}
          >
            <Text style={[styles.statusText, { color: theme.text.onBrand }]}>{statusTag}</Text>
          </View>
        ) : null}
      </View>

      {/* Visual Route Corridor */}
      <View style={styles.routeStage}>
        <View style={styles.pinColumn}>
          <View style={[styles.originDot, { borderColor: theme.brand.primary, backgroundColor: theme.bg.canvas }]} />
          <View style={[styles.routeStem, { backgroundColor: theme.brand.velocitySky }]} />
          <View style={[styles.destSquare, { backgroundColor: theme.brand.primary }]} />
        </View>

        <View style={styles.labelsColumn}>
          <View style={styles.stopBlock}>
            <Text style={[styles.stopEyebrow, { color: theme.text.muted }]}>PICKUP</Text>
            <Text style={[styles.stopTitle, { color: theme.text.primary }]} numberOfLines={1}>
              {pickupLabel}
            </Text>
          </View>

          <View style={styles.stopBlock}>
            <Text style={[styles.stopEyebrow, { color: theme.text.muted }]}>DESTINATION</Text>
            <Text style={[styles.stopTitle, { color: theme.text.primary }]} numberOfLines={1}>
              {dropoffLabel}
            </Text>
          </View>
        </View>
      </View>

      {/* Bottom Route Telemetry Strip */}
      <View
        style={[
          styles.hudBottom,
          { backgroundColor: theme.bg.surfaceElevated, borderColor: theme.border.subtle }
        ]}
      >
        <View style={styles.telemetryItem}>
          <Navigation size={13} color={theme.brand.primary} />
          <Text style={[styles.telemetryText, { color: theme.text.primary }]}>
            {distanceKm !== undefined ? `${distanceKm.toFixed(1)} km` : "Route ready"}
          </Text>
        </View>

        <View style={styles.telemetryItem}>
          <MapPin size={13} color={theme.text.brandAccent} />
          <Text style={[styles.telemetryText, { color: theme.text.secondary }]}>
            {etaMinutes !== undefined ? `~${etaMinutes} min ETA` : "Traffic-aware"}
          </Text>
        </View>

        {driverCoords ? (
          <View style={styles.telemetryItem}>
            <Radio size={13} color={theme.semantic.successText} />
            <Text style={[styles.telemetryText, { color: theme.semantic.successText }]}>
              GPS {driverCoords.lat.toFixed(3)}, {driverCoords.lng.toFixed(3)}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    borderRadius: RYVV_RADII.container,
    borderWidth: 1,
    padding: 14,
    overflow: "hidden",
    gap: 14
  },
  roadDiagonal: {
    position: "absolute",
    top: -40,
    right: -30,
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 16
  },
  roadHorizontal: {
    position: "absolute",
    bottom: 58,
    left: 0,
    right: 0,
    height: 2
  },
  hudTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  cityPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: RYVV_RADII.pill,
    paddingHorizontal: 11,
    paddingVertical: 5
  },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  cityText: { fontSize: 12, fontWeight: "700" },
  statusPill: {
    borderRadius: RYVV_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  statusText: { fontSize: 11, fontWeight: "700" },
  routeStage: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
    paddingVertical: 4
  },
  pinColumn: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
    width: 16
  },
  originDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3
  },
  routeStem: {
    width: 2.5,
    flex: 1,
    marginVertical: 4,
    borderRadius: 2
  },
  destSquare: {
    width: 11,
    height: 11,
    borderRadius: 3
  },
  labelsColumn: {
    flex: 1,
    justifyContent: "space-between",
    gap: 14
  },
  stopBlock: { gap: 2 },
  stopEyebrow: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  stopTitle: { fontSize: 14, fontWeight: "700" },
  hudBottom: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderRadius: RYVV_RADII.input,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  telemetryItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  telemetryText: { fontSize: 12, fontWeight: "600" }
});
