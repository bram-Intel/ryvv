import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { ChevronRight, Navigation } from "lucide-react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

export interface MapStopPoint {
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface RyvvInteractiveMapProps {
  pickup: MapStopPoint;
  dropoff?: MapStopPoint | null;
  driverCoords?: { lat: number; lng: number } | null;
  /** Optional live rider GPS position shown to Driver (or Rider) when live pickup location sharing is on */
  riderLiveCoords?: { lat: number; lng: number } | null;
  /** Optional live walking distance pill in meters (e.g. "180 m to pickup") */
  walkingDistanceMeters?: number | null;
  /** Optional road-snapped polyline points from OSRM / Routes API */
  routeCoordinates?: Array<{ lat: number; lng: number }>;
  showPickupCallout?: boolean;
  /** Compact non-interactive route preview mode (used in Trip History Detail receipts) */
  compactPreview?: boolean;
  onPressPickupCallout?: () => void;
  onPressRecenter?: () => void;
  topLeftSlot?: React.ReactNode;
  /** Floating right-side map controls stacked above the recenter FAB (e.g. Location Share beacon + Safety shield) */
  rightFloatingSlot?: React.ReactNode;
  height?: number | "full";
  /** Bottom inset reserved for floating booking sheets so route & recenter FAB stay unobstructed */
  bottomOverlayInset?: number;
}

/** Midnight Runway — sculpted deep-night radar style with crisp coastline & road contrast */
const MIDNIGHT_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#151f33" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8fa7c7" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#091122" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#263654" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#324973" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0b1933" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#1b2842" }] },
  { featureType: "poi.business", stylers: [{ visibility: "simplified" }] }
];

const DAYLIGHT_MAP_STYLE = [
  { featureType: "poi.business", stylers: [{ visibility: "simplified" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#d6e9ff" }] }
];

export function RyvvInteractiveMap({
  pickup,
  dropoff,
  driverCoords,
  riderLiveCoords,
  walkingDistanceMeters,
  routeCoordinates,
  showPickupCallout = true,
  compactPreview = false,
  onPressPickupCallout,
  onPressRecenter,
  topLeftSlot,
  rightFloatingSlot,
  height = "full",
  bottomOverlayInset = 0
}: RyvvInteractiveMapProps) {
  const { theme, isDark } = useRyvvTheme();
  const mapRef = useRef<MapView | null>(null);

  const polylineCoords =
    routeCoordinates && routeCoordinates.length >= 2
      ? routeCoordinates.map((pt) => ({ latitude: pt.lat, longitude: pt.lng }))
      : dropoff
        ? [
            { latitude: pickup.lat, longitude: pickup.lng },
            { latitude: dropoff.lat, longitude: dropoff.lng }
          ]
        : [];

  const region: Region = {
    latitude: pickup.lat,
    longitude: pickup.lng,
    latitudeDelta: dropoff ? Math.max(0.035, Math.abs(pickup.lat - dropoff.lat) * 2.2) : 0.018,
    longitudeDelta: dropoff ? Math.max(0.035, Math.abs(pickup.lng - dropoff.lng) * 2.2) : 0.018
  };

  useEffect(() => {
    if (!mapRef.current) return;
    if (dropoff) {
      mapRef.current.fitToCoordinates(
        [
          { latitude: pickup.lat, longitude: pickup.lng },
          { latitude: dropoff.lat, longitude: dropoff.lng },
          ...(driverCoords ? [{ latitude: driverCoords.lat, longitude: driverCoords.lng }] : [])
        ],
        {
          edgePadding: {
            top: 108,
            right: 52,
            bottom: Math.max(76, bottomOverlayInset + 40),
            left: 52
          },
          animated: true
        }
      );
    } else {
      mapRef.current.animateToRegion(region, 450);
    }
  }, [
    pickup.lat,
    pickup.lng,
    dropoff?.lat,
    dropoff?.lng,
    driverCoords?.lat,
    driverCoords?.lng,
    bottomOverlayInset
  ]);

  const handleRecenter = () => {
    mapRef.current?.animateToRegion(
      {
        latitude: pickup.lat,
        longitude: pickup.lng,
        latitudeDelta: 0.016,
        longitudeDelta: 0.016
      },
      350
    );
    onPressRecenter?.();
  };

  return (
    <View style={[styles.wrap, height === "full" ? styles.full : { height }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        customMapStyle={isDark ? MIDNIGHT_MAP_STYLE : DAYLIGHT_MAP_STYLE}
        showsUserLocation={!compactPreview}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        scrollEnabled={!compactPreview}
        zoomEnabled={!compactPreview}
        pitchEnabled={!compactPreview}
        rotateEnabled={!compactPreview}
      >
        {/* Pickup Pin */}
        <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={[styles.pickupRing, { backgroundColor: "rgba(11, 79, 217, 0.22)" }]}>
            <View style={[styles.pickupDot, { backgroundColor: theme.brand.primary }]} />
          </View>
        </Marker>

        {/* Dropoff Pin */}
        {dropoff ? (
          <Marker coordinate={{ latitude: dropoff.lat, longitude: dropoff.lng }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.dropoffPin, { backgroundColor: theme.text.primary, borderColor: theme.bg.canvas }]} />
          </Marker>
        ) : null}

        {/* Live Driver Marker */}
        {driverCoords ? (
          <Marker coordinate={{ latitude: driverCoords.lat, longitude: driverCoords.lng }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.driverBeacon, { backgroundColor: theme.brand.velocitySky, borderColor: "#FFFFFF" }]} />
          </Marker>
        ) : null}

        {/* Live Shared Rider Walking Beacon (visible on Driver map & Rider pickup map) */}
        {riderLiveCoords ? (
          <>
            <Marker
              coordinate={{ latitude: riderLiveCoords.lat, longitude: riderLiveCoords.lng }}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View style={styles.riderLiveOuter}>
                <View style={[styles.riderLiveDot, { backgroundColor: "#18A0FB" }]} />
              </View>
            </Marker>
            <Polyline
              coordinates={[
                { latitude: riderLiveCoords.lat, longitude: riderLiveCoords.lng },
                { latitude: pickup.lat, longitude: pickup.lng }
              ]}
              strokeColor="#38BDF8"
              strokeWidth={3}
              lineDashPattern={[6, 6]}
            />
          </>
        ) : null}

        {/* Double-Layered Electric Velocity Road-Snapped Route Corridor */}
        {polylineCoords.length >= 2 ? (
          <>
            <Polyline
              coordinates={polylineCoords}
              strokeColor="rgba(24, 160, 251, 0.28)"
              strokeWidth={10}
              lineCap="round"
              lineJoin="round"
            />
            <Polyline
              coordinates={polylineCoords}
              strokeColor={theme.brand.velocitySky}
              strokeWidth={4.5}
              lineCap="round"
              lineJoin="round"
            />
          </>
        ) : null}
      </MapView>

      {/* Top Left Floating Slot (Menu / Back Button) */}
      {topLeftSlot ? <View style={styles.topLeft}>{topLeftSlot}</View> : null}

      {/* Floating Pickup Point Callout Pill (inDrive-inspired clarity) */}
      {showPickupCallout ? (
        <View pointerEvents="box-none" style={styles.calloutCenter}>
          <Pressable
            onPress={onPressPickupCallout}
            style={[
              styles.calloutPill,
              {
                backgroundColor: isDark ? "rgba(10, 18, 36, 0.94)" : "rgba(255, 255, 255, 0.96)",
                borderColor: theme.border.subtle
              }
            ]}
          >
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.calloutLabel, { color: theme.text.muted }]}>Pickup point</Text>
              <Text style={[styles.calloutValue, { color: theme.text.primary }]} numberOfLines={1}>
                {pickup.name}
              </Text>
            </View>
            <ChevronRight size={16} color={theme.text.secondary} />
          </Pressable>
        </View>
      ) : null}

      {/* Optional Walking Distance-to-Pickup Pill */}
      {!compactPreview && typeof walkingDistanceMeters === "number" && walkingDistanceMeters >= 35 ? (
        <View
          pointerEvents="none"
          style={[
            styles.walkBadgeWrap,
            { top: showPickupCallout ? 74 : 18 }
          ]}
        >
          <View
            style={[
              styles.walkBadge,
              {
                backgroundColor: isDark ? "rgba(10, 18, 36, 0.94)" : "rgba(255, 255, 255, 0.96)",
                borderColor: theme.border.brand
              }
            ]}
          >
            <View style={[styles.walkDot, { backgroundColor: theme.brand.velocitySky }]} />
            <Text style={[styles.walkText, { color: theme.text.primary }]}>
              {walkingDistanceMeters >= 1000
                ? `${(walkingDistanceMeters / 1000).toFixed(1)} km to pickup`
                : `${Math.round(walkingDistanceMeters)} m to pickup`}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Floating Right Controls (Location Share Beacon + Safety Shield + Recenter FAB) */}
      {!compactPreview ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.rightControlsCol,
            { bottom: Math.max(20, bottomOverlayInset + 16) }
          ]}
        >
          {rightFloatingSlot}
          <Pressable
            onPress={handleRecenter}
            accessibilityRole="button"
            accessibilityLabel="Center map on pickup location"
            style={[
              styles.recenterFabInline,
              {
                backgroundColor: isDark ? "rgba(16, 27, 51, 0.94)" : "#FFFFFF",
                borderColor: theme.border.brand
              }
            ]}
          >
            <Navigation size={18} color={theme.brand.velocitySky} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: "100%",
    overflow: "hidden",
    position: "relative"
  },
  full: {
    flex: 1
  },
  topLeft: {
    position: "absolute",
    top: 14,
    left: 16,
    zIndex: 10
  },
  calloutCenter: {
    position: "absolute",
    top: 18,
    left: 72,
    right: 16,
    alignItems: "center",
    zIndex: 9
  },
  calloutPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: 260,
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    shadowColor: "#040814",
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  },
  calloutLabel: { fontSize: 11, fontWeight: "600" },
  calloutValue: { fontSize: 13, fontWeight: "800", marginTop: 1 },
  rightControlsCol: {
    position: "absolute",
    right: 16,
    alignItems: "flex-end",
    gap: 10,
    zIndex: 12
  },
  recenterFabInline: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#040814",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  },
  walkBadgeWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 9
  },
  walkBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 6,
    shadowColor: "#040814",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3
  },
  walkDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  walkText: {
    fontSize: 12.5,
    fontWeight: "800"
  },
  riderLiveOuter: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(24, 160, 251, 0.28)",
    alignItems: "center",
    justifyContent: "center"
  },
  riderLiveDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2.5,
    borderColor: "#FFFFFF"
  },
  pickupRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center"
  },
  pickupDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: "#FFFFFF"
  },
  dropoffPin: {
    width: 15,
    height: 15,
    borderRadius: 4,
    borderWidth: 2.5
  },
  driverBeacon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 3
  }
});
