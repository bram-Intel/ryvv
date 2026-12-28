import type { GeoPoint } from "@ryvv/shared";

export interface PresetLandmark extends GeoPoint {
  id: string;
  citySlug: "lagos" | "abuja";
  name: string;
  address: string;
}

/**
 * Zero-latency built-in Lagos & Abuja landmarks shown before querying PostgreSQL pg_trgm cache.
 * Keeps Google Places API spend near $0 at launch while giving instant UX.
 */
export const RYVV_LAUNCH_LANDMARKS: readonly PresetLandmark[] = [
  {
    id: "lagos-lekki-1",
    citySlug: "lagos",
    name: "Lekki Phase 1 Gate",
    address: "Admiralty Way, Lekki Phase 1, Lagos",
    lat: 6.4478,
    lng: 3.4723
  },
  {
    id: "lagos-vi-adeola",
    citySlug: "lagos",
    name: "Victoria Island (Adeola Odeku)",
    address: "Adeola Odeku Street, Victoria Island, Lagos",
    lat: 6.4281,
    lng: 3.4219
  },
  {
    id: "lagos-ikeja-city-mall",
    citySlug: "lagos",
    name: "Ikeja City Mall",
    address: "Obafemi Awolowo Way, Alausa, Ikeja, Lagos",
    lat: 6.6143,
    lng: 3.3581
  },
  {
    id: "lagos-mmia",
    citySlug: "lagos",
    name: "Murtala Muhammed Airport (MMIA)",
    address: "Airport Road, Ikeja, Lagos",
    lat: 6.5774,
    lng: 3.3212
  },
  {
    id: "lagos-yaba-tech",
    citySlug: "lagos",
    name: "Yaba Tech / Herbert Macaulay",
    address: "Herbert Macaulay Way, Yaba, Lagos",
    lat: 6.5177,
    lng: 3.3746
  },
  {
    id: "lagos-ikoyi-falomo",
    citySlug: "lagos",
    name: "Ikoyi (Falomo Roundabout)",
    address: "Awolowo Road, Ikoyi, Lagos",
    lat: 6.4439,
    lng: 3.4241
  },
  {
    id: "lagos-isolo-okota",
    citySlug: "lagos",
    name: "Isolo / Okota",
    address: "Okota Road, Isolo, Lagos",
    lat: 6.5162,
    lng: 3.3118
  },
  {
    id: "lagos-festac-amuwo",
    citySlug: "lagos",
    name: "Festac Town / Amuwo Odofin",
    address: "23 Road, Festac Town, Lagos",
    lat: 6.4664,
    lng: 3.2835
  },
  {
    id: "lagos-surulere",
    citySlug: "lagos",
    name: "Surulere (Adeniran Ogunsanya)",
    address: "Adeniran Ogunsanya Street, Surulere, Lagos",
    lat: 6.4972,
    lng: 3.3568
  },
  {
    id: "abuja-wuse-2",
    citySlug: "abuja",
    name: "Wuse II (Adetokunbo Ademola)",
    address: "Adetokunbo Ademola Crescent, Wuse II, Abuja",
    lat: 9.0765,
    lng: 7.4767
  },
  {
    id: "abuja-jabi-mall",
    citySlug: "abuja",
    name: "Jabi Lake Mall",
    address: "Bala Sokoto Way, Jabi, Abuja",
    lat: 9.0764,
    lng: 7.4253
  },
  {
    id: "abuja-maitama",
    citySlug: "abuja",
    name: "Maitama (Transcorp Hilton)",
    address: "1 Aguiyi Ironsi St, Maitama, Abuja",
    lat: 9.0757,
    lng: 7.4932
  },
  {
    id: "abuja-gwarinpa",
    citySlug: "abuja",
    name: "Gwarinpa 3rd Avenue",
    address: "3rd Avenue, Gwarinpa Estate, Abuja",
    lat: 9.1099,
    lng: 7.4042
  },
  {
    id: "abuja-airport",
    citySlug: "abuja",
    name: "Nnamdi Azikiwe Int'l Airport",
    address: "Airport Expressway, Abuja FCT",
    lat: 9.0068,
    lng: 7.2632
  }
] as const;

export function getCityLandmarks(citySlug: "lagos" | "abuja"): PresetLandmark[] {
  return RYVV_LAUNCH_LANDMARKS.filter((l) => l.citySlug === citySlug);
}

/**
 * RFC 4122 UUID v4 generator compatible across Hermes, React Native, Node, and Web
 * without requiring native crypto polyfills.
 */
export function createIdempotencyKey(): string {
  const globalCrypto = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (globalCrypto && typeof globalCrypto.randomUUID === "function") {
    return globalCrypto.randomUUID();
  }
  const hex = "0123456789abcdef";
  let uuid = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += "-";
    } else if (i === 14) {
      uuid += "4";
    } else if (i === 19) {
      uuid += hex[(Math.floor(Math.random() * 16) & 0x3) | 0x8];
    } else {
      uuid += hex[Math.floor(Math.random() * 16)];
    }
  }
  return uuid;
}
