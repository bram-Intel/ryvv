import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { createAuthGuards } from "../identity/auth-guard.js";
import type { PushNotificationService } from "./push-service.js";

const registerPushSchema = z.object({
  token: z.string().min(16).max(512),
  platform: z.enum(["android", "ios", "web"]).default("android")
});

export function registerPushRoutes(
  app: FastifyInstance,
  deps: { pushService: PushNotificationService; guards: ReturnType<typeof createAuthGuards> }
): void {
  const { pushService, guards } = deps;

  /** POST /v1/auth/push-token — Register device FCM or Expo Push token */
  app.post(
    "/v1/auth/push-token",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const parsed = registerPushSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }
      const res = await pushService.registerToken({
        userId: request.authUser!.sub,
        token: parsed.data.token,
        platform: parsed.data.platform,
        appRole: request.authUser!.role
      });
      return reply.code(200).send(res);
    }
  );

  /** DELETE /v1/auth/push-token — Unregister device push token on sign-out */
  app.delete(
    "/v1/auth/push-token",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const parsed = z.object({ token: z.string().min(10) }).safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR" } });
      }
      await pushService.unregisterToken(parsed.data.token);
      return reply.code(200).send({ unregistered: true });
    }
  );
}
