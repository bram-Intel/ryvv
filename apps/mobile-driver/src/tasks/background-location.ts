import { Platform } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { getSecureItem, resolveDefaultApiUrl, type MobileSession } from "@ryvv/mobile-core";

export const DRIVER_BG_LOCATION_TASK = "RYVV_DRIVER_BACKGROUND_LOCATION_V1";
export const DRIVER_SESSION_STORAGE_KEY = "ryvv_driver_session_v1";

export type DriverTrackingCadence = "IDLE" | "ACTIVE_TRIP";

let activeCadence: DriverTrackingCadence | null = null;

/**
 * Registers background GPS streaming strictly for the RYVV Driver app.
 * Sends heading, speed, and coordinates to POST /v1/drivers/location so Redis GEO
 * heartbeats (45s TTL) remain fresh even while the driver navigates in Google Maps / Waze.
 */
if (Platform.OS !== "web" && !TaskManager.isTaskDefined(DRIVER_BG_LOCATION_TASK)) {
  TaskManager.defineTask(DRIVER_BG_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations;
    const latest = locations?.[locations.length - 1];
    if (!latest) return;

    const rawSession = await getSecureItem(DRIVER_SESSION_STORAGE_KEY);
    if (!rawSession) return;

    let session: MobileSession | null = null;
    try {
      session = JSON.parse(rawSession) as MobileSession;
    } catch {
      return;
    }
    if (!session?.accessToken) return;

    const baseUrl = resolveDefaultApiUrl();
    await fetch(`${baseUrl}/v1/drivers/location`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.accessToken}`
      },
      body: JSON.stringify({
        lat: latest.coords.latitude,
        lng: latest.coords.longitude,
        heading:
          typeof latest.coords.heading === "number" && latest.coords.heading >= 0
            ? latest.coords.heading
            : undefined,
        speedMps:
          typeof latest.coords.speed === "number" && latest.coords.speed >= 0
            ? latest.coords.speed
            : undefined,
        accuracyMeters: latest.coords.accuracy ?? undefined,
        timestampMs: Math.round(latest.timestamp || Date.now())
      })
    }).catch(() => undefined);
  });
}

function buildLocationOptions(mode: DriverTrackingCadence): Location.LocationTaskOptions {
  const highFreq = mode === "ACTIVE_TRIP";
  return {
    accuracy: highFreq ? Location.Accuracy.High : Location.Accuracy.Balanced,
    // Adaptive battery-aware cadence: 4s/10m during active trip, 10s/30m while waiting online
    timeInterval: highFreq ? 4_000 : 10_000,
    distanceInterval: highFreq ? 10 : 30,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: highFreq ? "RYVV Driver — Trip Active" : "RYVV Driver — Online",
      notificationBody: highFreq
        ? "Streaming live trip GPS for rider arrival accuracy."
        : "Sharing live location for nearby Lagos trip dispatch.",
      notificationColor: "#0B4FD9"
    }
  };
}

export async function startDriverBackgroundTracking(
  mode: DriverTrackingCadence = "IDLE"
): Promise<boolean> {
  if (Platform.OS === "web") {
    activeCadence = mode;
    return true;
  }

  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;

  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false;

  const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(
    DRIVER_BG_LOCATION_TASK
  ).catch(() => false);

  if (alreadyRunning && activeCadence === mode) {
    return true;
  }
  if (alreadyRunning) {
    await Location.stopLocationUpdatesAsync(DRIVER_BG_LOCATION_TASK).catch(() => undefined);
  }

  await Location.startLocationUpdatesAsync(DRIVER_BG_LOCATION_TASK, buildLocationOptions(mode));
  activeCadence = mode;
  return true;
}

export async function setDriverTrackingCadence(mode: DriverTrackingCadence): Promise<void> {
  if (Platform.OS === "web" || activeCadence === mode) return;
  const running = await Location.hasStartedLocationUpdatesAsync(DRIVER_BG_LOCATION_TASK).catch(
    () => false
  );
  if (!running) return;
  await startDriverBackgroundTracking(mode).catch(() => undefined);
}

export async function stopDriverBackgroundTracking(): Promise<void> {
  activeCadence = null;
  if (Platform.OS === "web") return;
  const running = await Location.hasStartedLocationUpdatesAsync(DRIVER_BG_LOCATION_TASK).catch(
    () => false
  );
  if (running) {
    await Location.stopLocationUpdatesAsync(DRIVER_BG_LOCATION_TASK).catch(() => undefined);
  }
}
