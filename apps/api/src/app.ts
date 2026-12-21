import Fastify, { type FastifyInstance } from "fastify";
import { PRICING_MODES, SERVICE_TYPES } from "@ryvv/shared";
import { loadEnv, type AppEnv } from "./config/env.js";

export function buildApp(envOverrides?: Partial<AppEnv>): FastifyInstance {
  const env = { ...loadEnv(), ...envOverrides };

  const app = Fastify({
    logger: env.NODE_ENV === "test" ? false : { level: env.LOG_LEVEL },
    requestIdHeader: "x-request-id"
  });

  app.get("/health", async () => ({
    status: "ok",
    service: "ryvv-api",
    env: env.NODE_ENV,
    timestamp: new Date().toISOString()
  }));

  app.get("/v1/meta", async () => ({
    name: "RYVV Mobility API",
    version: "0.1.0",
    supportedServices: SERVICE_TYPES,
    supportedPricingModes: PRICING_MODES
  }));

  return app;
}
