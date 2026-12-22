import type { ImageSourcePropType } from "react-native";

export const RIDER_LOGO: ImageSourcePropType = require("../assets/ryvv-logo.png");
const GO_ICON: ImageSourcePropType = require("../assets/fleet/go.webp");

export const RIDER_FLEET_ICONS: Record<string, ImageSourcePropType> = {
  GO: GO_ICON,
  ECONOMY: GO_ICON,
  COMFORT: require("../assets/fleet/comfort.webp"),
  EXECUTIVE: require("../assets/fleet/executive.webp"),
  DELIVERY: require("../assets/fleet/delivery.webp"),
  FLIGHTS: require("../assets/fleet/flights.webp"),
  LOGISTICS: require("../assets/fleet/logistics.webp")
};

export const RIDER_ILLUSTRATIONS = {
  welcomeCharacters: require("../assets/illustrations/welcome-characters.webp") as ImageSourcePropType,
  promoBanner: require("../assets/illustrations/promo-banner.webp") as ImageSourcePropType,
  emptyReceipt: require("../assets/illustrations/empty-receipt.webp") as ImageSourcePropType
};

export function getFleetIconForCode(code: string): ImageSourcePropType {
  return RIDER_FLEET_ICONS[code.toUpperCase()] ?? GO_ICON;
}
