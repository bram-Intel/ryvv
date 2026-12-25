import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql as drizzleSql } from "drizzle-orm";
import { createDbConnection } from "./client.js";
import {
  cachedPlaces,
  ledgerAccounts,
  serviceZones,
  users,
  vehicleCategories
} from "./schema/index.js";

const LAGOS_POLYGON_GEOJSON = {
  type: "Polygon",
  coordinates: [
    [
      [2.7, 6.35],
      [4.35, 6.35],
      [4.35, 6.75],
      [2.7, 6.75],
      [2.7, 6.35]
    ]
  ]
};

const ABUJA_POLYGON_GEOJSON = {
  type: "Polygon",
  coordinates: [
    [
      [6.75, 8.4],
      [7.65, 8.4],
      [7.65, 9.35],
      [6.75, 9.35],
      [6.75, 8.4]
    ]
  ]
};

/**
 * Idempotent seed for Lagos & Abuja zones, categories, landmarks, system ledger accounts, and Super Admin.
 */
export async function seedDatabase(databaseUrl: string): Promise<{
  zonesSeeded: string[];
  adminEmail: string;
}> {
  const conn = createDbConnection(databaseUrl, { maxConnections: 2 });
  const { db } = conn;

  try {
    const zonesConfig = [
      {
        slug: "lagos",
        name: "Lagos Metropolitan",
        stateCode: "LA",
        pricingMode: "BIDDING" as const,
        boundaryGeojson: LAGOS_POLYGON_GEOJSON,
        stateLevyKobo: 2_000, // ₦20 Lagos Road Improvement Fund
        digitalBookingFeeKobo: 15_000, // ₦150 transparent Paystack digital payment fee
        driverDebtCeilingKobo: 1_000_000, // ₦10,000 cash commission cap
        isActive: true,
        requiredKycDocs: [
          "NIN",
          "DRIVERS_LICENSE",
          "LASDRI",
          "LASRRA",
          "HACKNEY_PERMIT",
          "ROADWORTHINESS",
          "COMPREHENSIVE_INSURANCE"
        ],
        categories: [
          {
            code: "ECONOMY",
            name: "RYVV Go",
            baseFareKobo: 100_000,
            perKmKobo: 25_000,
            perMinuteKobo: 5_000,
            minFareKobo: 200_000,
            commissionBps: 1_500,
            minBidRatioBps: 7_500,
            seatCapacity: 4
          },
          {
            code: "COMFORT",
            name: "RYVV Comfort",
            baseFareKobo: 150_000,
            perKmKobo: 35_000,
            perMinuteKobo: 7_000,
            minFareKobo: 300_000,
            commissionBps: 1_500,
            minBidRatioBps: 8_000,
            seatCapacity: 4
          },
          {
            code: "EXECUTIVE",
            name: "RYVV Executive",
            baseFareKobo: 250_000,
            perKmKobo: 55_000,
            perMinuteKobo: 10_000,
            minFareKobo: 500_000,
            commissionBps: 1_800,
            minBidRatioBps: 8_500,
            seatCapacity: 4
          }
        ],
        landmarks: [
          {
            name: "Murtala Muhammed International Airport (MMIA)",
            address: "Airport Road, Ikeja, Lagos",
            placeId: "ryvv_seed_lagos_mmia",
            lat: 6.5774,
            lng: 3.3212
          },
          {
            name: "Lekki Phase 1 Gate",
            address: "Admiralty Way, Lekki Phase 1, Lagos",
            placeId: "ryvv_seed_lagos_lekki_p1",
            lat: 6.4474,
            lng: 3.4723
          },
          {
            name: "Victoria Island (Adeola Odeku)",
            address: "Adeola Odeku Street, Victoria Island, Lagos",
            placeId: "ryvv_seed_lagos_vi",
            lat: 6.4281,
            lng: 3.4219
          },
          {
            name: "Ikeja City Mall",
            address: "Obafemi Awolowo Way, Alausa, Ikeja, Lagos",
            placeId: "ryvv_seed_lagos_icm",
            lat: 6.6143,
            lng: 3.3581
          },
          {
            name: "Yaba College of Technology",
            address: "Herbert Macaulay Way, Yaba, Lagos",
            placeId: "ryvv_seed_lagos_yabatech",
            lat: 6.5173,
            lng: 3.3746
          }
        ]
      },
      {
        slug: "abuja",
        name: "Abuja FCT",
        stateCode: "FC",
        pricingMode: "BIDDING" as const,
        boundaryGeojson: ABUJA_POLYGON_GEOJSON,
        stateLevyKobo: 0,
        digitalBookingFeeKobo: 15_000,
        driverDebtCeilingKobo: 1_000_000,
        isActive: false, // Planned Phase 2 expansion after Lagos commercial launch
        requiredKycDocs: [
          "NIN",
          "DRIVERS_LICENSE",
          "VEHICLE_REGISTRATION",
          "ROADWORTHINESS",
          "INSURANCE"
        ],
        categories: [
          {
            code: "ECONOMY",
            name: "RYVV Go",
            baseFareKobo: 90_000,
            perKmKobo: 22_000,
            perMinuteKobo: 4_000,
            minFareKobo: 180_000,
            commissionBps: 1_500,
            minBidRatioBps: 7_500,
            seatCapacity: 4
          },
          {
            code: "COMFORT",
            name: "RYVV Comfort",
            baseFareKobo: 140_000,
            perKmKobo: 32_000,
            perMinuteKobo: 6_000,
            minFareKobo: 280_000,
            commissionBps: 1_500,
            minBidRatioBps: 8_000,
            seatCapacity: 4
          },
          {
            code: "EXECUTIVE",
            name: "RYVV Executive",
            baseFareKobo: 230_000,
            perKmKobo: 50_000,
            perMinuteKobo: 9_000,
            minFareKobo: 450_000,
            commissionBps: 1_800,
            minBidRatioBps: 8_500,
            seatCapacity: 4
          }
        ],
        landmarks: [
          {
            name: "Nnamdi Azikiwe International Airport",
            address: "Airport Road, Abuja, FCT",
            placeId: "ryvv_seed_abuja_naia",
            lat: 9.0068,
            lng: 7.2632
          },
          {
            name: "Wuse II (Adetokunbo Ademola Crescent)",
            address: "Wuse II, Abuja, FCT",
            placeId: "ryvv_seed_abuja_wuse2",
            lat: 9.0765,
            lng: 7.4796
          },
          {
            name: "Jabi Lake Mall",
            address: "Bala Sokoto Way, Jabi, Abuja",
            placeId: "ryvv_seed_abuja_jabi",
            lat: 9.0764,
            lng: 7.4254
          },
          {
            name: "Maitama District",
            address: "Aguiyi Ironsi Street, Maitama, Abuja",
            placeId: "ryvv_seed_abuja_maitama",
            lat: 9.0882,
            lng: 7.4934
          },
          {
            name: "Garki Area 11",
            address: "Ahmadu Bello Way, Garki, Abuja",
            placeId: "ryvv_seed_abuja_garki11",
            lat: 9.0355,
            lng: 7.5036
          }
        ]
      }
    ];

    const zonesSeeded: string[] = [];

    for (const z of zonesConfig) {
      const geojsonText = JSON.stringify(z.boundaryGeojson);

      await db
        .insert(serviceZones)
        .values({
          slug: z.slug,
          name: z.name,
          stateCode: z.stateCode,
          pricingMode: z.pricingMode,
          boundaryGeojson: z.boundaryGeojson,
          boundaryGeom: drizzleSql`ST_SetSRID(ST_GeomFromGeoJSON(${geojsonText}), 4326)`,
          stateLevyKobo: z.stateLevyKobo,
          digitalBookingFeeKobo: z.digitalBookingFeeKobo,
          driverDebtCeilingKobo: z.driverDebtCeilingKobo,
          requiredKycDocs: z.requiredKycDocs,
          isActive: z.isActive
        })
        .onConflictDoNothing({ target: serviceZones.slug });

      const [zoneRow] = await db
        .select()
        .from(serviceZones)
        .where(eq(serviceZones.slug, z.slug))
        .limit(1);

      if (!zoneRow) continue;
      zonesSeeded.push(zoneRow.slug);

      for (const cat of z.categories) {
        await db
          .insert(vehicleCategories)
          .values({
            zoneId: zoneRow.id,
            serviceType: "RIDE",
            code: cat.code,
            name: cat.name,
            baseFareKobo: cat.baseFareKobo,
            perKmKobo: cat.perKmKobo,
            perMinuteKobo: cat.perMinuteKobo,
            minFareKobo: cat.minFareKobo,
            commissionBps: cat.commissionBps,
            minBidRatioBps: cat.minBidRatioBps,
            seatCapacity: cat.seatCapacity
          })
          .onConflictDoNothing();
      }

      for (const place of z.landmarks) {
        await db
          .insert(cachedPlaces)
          .values({
            zoneId: zoneRow.id,
            name: place.name,
            address: place.address,
            placeId: place.placeId,
            lat: place.lat,
            lng: place.lng
          })
          .onConflictDoNothing({ target: cachedPlaces.placeId });
      }
    }

    // System Double-Entry Ledger Accounts
    const systemAccounts = [
      { code: "SYS_PLATFORM_REVENUE_NGN", accountType: "PLATFORM_REVENUE" as const },
      { code: "SYS_LAGOS_LEVY_PAYABLE_NGN", accountType: "STATE_LEVY_PAYABLE" as const },
      { code: "SYS_PAYSTACK_CLEARING_NGN", accountType: "PAYSTACK_CLEARING" as const },
      { code: "SYS_CASH_CLEARING_NGN", accountType: "CASH_CLEARING" as const },
      { code: "SYS_TRIP_ESCROW_NGN", accountType: "TRIP_ESCROW" as const }
    ];

    for (const acc of systemAccounts) {
      await db
        .insert(ledgerAccounts)
        .values({
          ownerUserId: null,
          code: acc.code,
          accountType: acc.accountType,
          currency: "NGN",
          balanceKobo: 0
        })
        .onConflictDoNothing({ target: ledgerAccounts.code });
    }

    // Initial Super Admin Account (uses Email/WhatsApp OTP — no static password to leak!)
    const adminEmail = "admin@ryvv.app";
    await db
      .insert(users)
      .values({
        phoneE164: "+2348000000001",
        email: adminEmail,
        phoneVerifiedAt: new Date(),
        emailVerifiedAt: new Date(),
        fullName: "RYVV Super Admin",
        role: "ADMIN",
        isActive: true
      })
      .onConflictDoNothing({ target: users.email });

    return { zonesSeeded, adminEmail };
  } finally {
    await conn.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url =
    process.env.DATABASE_URL ?? "postgresql://ryvv:ryvv_dev_password@localhost:5432/ryvv_dev";
  seedDatabase(url)
    .then((res) => {
      console.log(`Seed complete. Zones: ${res.zonesSeeded.join(", ")}; Admin: ${res.adminEmail}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
