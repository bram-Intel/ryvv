import * as Sentry from "@sentry/node";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import { createDbConnection, sql, type DbConnection } from "@ryvv/db";
import { PRICING_MODES, SERVICE_TYPES } from "@ryvv/shared";
import { loadEnv, type AppEnv } from "./config/env.js";
import { createRedisService, type RedisService } from "./lib/redis.js";
import { registerAdminGrowthRoutes } from "./modules/admin/admin-growth-routes.js";
import { registerDriverRoutes } from "./modules/drivers/driver-routes.js";
import { R2StorageService } from "./modules/drivers/storage-service.js";
import { GeoMatchingService } from "./modules/geo/geo-service.js";
import { createAuthGuards } from "./modules/identity/auth-guard.js";
import { registerAuthRoutes } from "./modules/identity/auth-routes.js";
import {
  createGoogleOAuthVerifier,
  type GoogleOAuthVerifier
} from "./modules/identity/google-oauth.js";
import { JwtService } from "./modules/identity/jwt.js";
import { MultiChannelOtpDispatcher } from "./modules/identity/otp-providers.js";
import { registerFinanceRoutes } from "./modules/ledger/finance-routes.js";
import { LedgerService } from "./modules/ledger/ledger-service.js";
import { PaystackGateway } from "./modules/ledger/payment-gateway.js";
import { registerPushRoutes } from "./modules/notifications/push-routes.js";
import { PushNotificationService } from "./modules/notifications/push-service.js";
import { createRealtimeGateway, type RealtimeGateway } from "./modules/realtime/socket-gateway.js";
import { registerTripRoutes } from "./modules/rides/trip-routes.js";
import { TripService } from "./modules/rides/trip-service.js";
import { registerZoneRoutes } from "./modules/zones/zone-routes.js";

export interface BuildAppOptions {
  envOverrides?: Partial<AppEnv>;
  /** Set false for isolated unit tests that don't require live Postgres/Redis */
  connectInfra?: boolean;
  googleOAuthVerifier?: GoogleOAuthVerifier;
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const env = { ...loadEnv(), ...options.envOverrides };
  const connectInfra = options.connectInfra ?? true;

  const app = Fastify({
    logger: env.NODE_ENV === "test" ? false : { level: env.LOG_LEVEL },
    requestIdHeader: "x-request-id",
    trustProxy: true
  });

  if (env.SENTRY_DSN && env.NODE_ENV !== "test") {
    Sentry.setupFastifyErrorHandler(app);
  }

  void app.register(helmet, { contentSecurityPolicy: false });
  void app.register(cors, {
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(",").map((o) => o.trim()),
    credentials: true
  });

  let dbConn: DbConnection | null = null;
  let redis: RedisService | null = null;
  let realtime: RealtimeGateway | null = null;

  if (connectInfra) {
    dbConn = createDbConnection(env.DATABASE_URL);
    redis = createRedisService(env.REDIS_URL);

    const jwtService = new JwtService(env);
    const otpDispatcher = new MultiChannelOtpDispatcher(env);
    const googleOAuthVerifier = options.googleOAuthVerifier ?? createGoogleOAuthVerifier(env);
    const guards = createAuthGuards(jwtService);
    const geoService = new GeoMatchingService(redis.client);
    const storageService = new R2StorageService(env);
    const ledgerService = new LedgerService(dbConn.db);
    const paymentGateway = new PaystackGateway(env);
    const pushService = new PushNotificationService(dbConn.db, env);

    realtime = createRealtimeGateway({
      httpServer: app.server,
      redis: redis.client,
      db: dbConn.db,
      jwtService,
      geoService,
      storageService,
      corsOrigin: env.CORS_ORIGIN
    });

    const tripService = new TripService(
      dbConn.db,
      redis.client,
      geoService,
      realtime,
      ledgerService,
      pushService,
      storageService
    );

    registerAuthRoutes(app, {
      db: dbConn.db,
      redis,
      env,
      jwtService,
      otpDispatcher,
      googleOAuthVerifier,
      guards,
      storageService
    });

    registerPushRoutes(app, {
      pushService,
      guards
    });

    registerZoneRoutes(app, {
      db: dbConn.db,
      guards
    });

    registerDriverRoutes(app, {
      db: dbConn.db,
      geoService,
      storageService,
      guards
    });

    registerTripRoutes(app, {
      tripService,
      env,
      guards
    });

    registerFinanceRoutes(app, {
      db: dbConn.db,
      ledgerService,
      paymentGateway,
      guards
    });

    registerAdminGrowthRoutes(app, {
      db: dbConn.db,
      env,
      pushService,
      guards
    });

    let expirySweepTimer: NodeJS.Timeout | null = null;
    if (env.NODE_ENV !== "test") {
      expirySweepTimer = setInterval(() => {
        void tripService.sweepExpiredTripsAndOffers().catch(() => undefined);
      }, 15_000);
      expirySweepTimer.unref();
    }

    app.addHook("onClose", async () => {
      if (expirySweepTimer) clearInterval(expirySweepTimer);
      await Promise.allSettled([realtime?.close(), dbConn?.close(), redis?.close()]);
    });
  }

  app.get("/health", async (_request, reply) => {
    if (!connectInfra || !dbConn || !redis) {
      return {
        status: "ok",
        service: "ryvv-api",
        env: env.NODE_ENV,
        infra: "detached",
        timestamp: new Date().toISOString()
      };
    }

    try {
      await dbConn.db.execute(sql`SELECT 1`);
      const redisOk = await redis.ping();
      return {
        status: redisOk ? "ok" : "degraded",
        service: "ryvv-api",
        env: env.NODE_ENV,
        checks: { postgres: "ok", redis: redisOk ? "ok" : "error" },
        timestamp: new Date().toISOString()
      };
    } catch {
      return reply.code(503).send({
        status: "degraded",
        service: "ryvv-api",
        checks: { postgres: "error" }
      });
    }
  });

  app.get("/v1/meta", async () => ({
    name: "RYVV Mobility API",
    version: "0.5.0",
    supportedServices: SERVICE_TYPES,
    supportedPricingModes: PRICING_MODES
  }));

  return app;
}
