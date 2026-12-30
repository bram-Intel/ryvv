import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  acceptTripOfferSchema,
  createTripRequestSchema,
  geoPointSchema,
  submitDriverOfferSchema
} from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";
import { issueTripVoiceCallToken } from "../calls/voice-token-service.js";
import type { createAuthGuards } from "../identity/auth-guard.js";
import { TripDomainError, type TripService } from "./trip-service.js";

const estimateBodySchema = z.object({
  pickup: geoPointSchema,
  dropoff: geoPointSchema
});

const startTripBodySchema = z.object({
  pickupPin: z.string().regex(/^\d{4}$/).optional()
});

const cancelTripBodySchema = z.object({
  reason: z.string().max(240).optional()
});

const sosBodySchema = z.object({
  description: z.string().min(3).max(500).default("Emergency SOS triggered during trip"),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional()
});

const chatMessageBodySchema = z.object({
  body: z.string().min(1).max(500)
});

const rateTripBodySchema = z.object({
  stars: z.number().int().min(1).max(5),
  tags: z.array(z.string().max(40)).max(6).optional(),
  comment: z.string().max(400).optional()
});

function handleTripError(reply: FastifyReply, err: unknown) {
  if (err instanceof TripDomainError) {
    return reply.code(err.statusCode).send({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      }
    });
  }
  throw err;
}

export function registerTripRoutes(
  app: FastifyInstance,
  deps: { tripService: TripService; env?: AppEnv; guards: ReturnType<typeof createAuthGuards> }
): void {
  const { tripService, env, guards } = deps;

  /** POST /v1/trips/estimate — Fare estimate across all categories in pickup zone */
  app.post("/v1/trips/estimate", async (request, reply) => {
    const parsed = estimateBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
      });
    }
    try {
      const result = await tripService.estimateFares(parsed.data);
      return reply.code(200).send(result);
    } catch (err) {
      return handleTripError(reply, err);
    }
  });

  /** GET /v1/trips/active — Offline reconnect state reconciliation */
  app.get(
    "/v1/trips/active",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const result = await tripService.getActiveTripForUser(
        request.authUser!.sub,
        request.authUser!.role
      );
      return reply.code(200).send(result);
    }
  );

  /** GET /v1/trips/history — Paginated trip order history for Rider or Driver */
  app.get(
    "/v1/trips/history",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const query = z
        .object({
          limit: z.coerce.number().int().min(1).max(50).default(25),
          perspective: z.enum(["RIDER", "DRIVER"]).optional()
        })
        .parse(request.query ?? {});
      const effectiveRole = query.perspective ?? request.authUser!.role;
      const result = await tripService.getTripHistoryForUser(
        request.authUser!.sub,
        effectiveRole,
        query.limit
      );
      return reply.code(200).send(result);
    }
  );

  /** GET /v1/trips/:tripId/share — Privacy-safe public live safety share tracker */
  app.get("/v1/trips/:tripId/share", async (request, reply) => {
    const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", message: "Invalid trip tracking link." }
      });
    }
    try {
      const result = await tripService.getPublicTripShare(params.data.tripId);
      return reply.code(200).send(result);
    } catch (err) {
      return handleTripError(reply, err);
    }
  });

  /** POST /v1/trips — Idempotent ride creation (FIXED or inDrive BIDDING) */
  app.post(
    "/v1/trips",
    { preHandler: [guards.requireRoles("RIDER", "ADMIN")] },
    async (request, reply) => {
      const parsed = createTripRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", details: parsed.error.flatten() }
        });
      }
      try {
        const result = await tripService.createTrip(request.authUser!.sub, parsed.data);
        return reply.code(result.idempotentReplay ? 200 : 201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/offers — Driver submits inDrive bid/counter-offer */
  app.post(
    "/v1/trips/:tripId/offers",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = submitDriverOfferSchema
        .omit({ tripId: true })
        .safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid driver offer payload." }
        });
      }

      try {
        const result = await tripService.submitDriverOffer(request.authUser!.sub, {
          ...body.data,
          tripId: params.data.tripId
        });
        return reply.code(result.idempotentReplay ? 200 : 201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/offers/:offerId/accept — Rider accepts winning driver bid */
  app.post(
    "/v1/trips/:tripId/offers/:offerId/accept",
    { preHandler: [guards.requireRoles("RIDER", "ADMIN")] },
    async (request, reply) => {
      const params = z
        .object({ tripId: z.string().uuid(), offerId: z.string().uuid() })
        .safeParse(request.params);
      const body = acceptTripOfferSchema
        .pick({ idempotencyKey: true })
        .safeParse(request.body);

      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid offer acceptance request." }
        });
      }

      try {
        const result = await tripService.acceptTripOffer(request.authUser!.sub, {
          tripId: params.data.tripId,
          offerId: params.data.offerId,
          idempotencyKey: body.data.idempotencyKey
        });
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/offers/:offerId/reject — Rider declines a driver's offer */
  app.post(
    "/v1/trips/:tripId/offers/:offerId/reject",
    { preHandler: [guards.requireRoles("RIDER", "ADMIN")] },
    async (request, reply) => {
      const params = z
        .object({ tripId: z.string().uuid(), offerId: z.string().uuid() })
        .safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid offer rejection request." }
        });
      }
      try {
        const result = await tripService.rejectTripOffer(
          request.authUser!.sub,
          params.data.tripId,
          params.data.offerId
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/decline — Driver declines an incoming ride request */
  app.post(
    "/v1/trips/:tripId/decline",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Invalid tripId." }
        });
      }
      try {
        const result = await tripService.declineTripRequest(
          request.authUser!.sub,
          params.data.tripId
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/accept — Driver atomically claims FIXED fare trip */
  app.post(
    "/v1/trips/:tripId/accept",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        const result = await tripService.acceptFixedTrip(request.authUser!.sub, params.data.tripId);
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/arrive — Driver arrived at pickup */
  app.post(
    "/v1/trips/:tripId/arrive",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        const result = await tripService.markDriverArrived(
          request.authUser!.sub,
          params.data.tripId
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/start — Start ride (verifies optional 4-digit pickup PIN) */
  app.post(
    "/v1/trips/:tripId/start",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = startTripBodySchema.safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid start payload." } });
      }
      try {
        const result = await tripService.startTrip(
          request.authUser!.sub,
          params.data.tripId,
          body.data.pickupPin
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/complete — Finish ride */
  app.post(
    "/v1/trips/:tripId/complete",
    { preHandler: [guards.requireRoles("DRIVER", "ADMIN")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        const result = await tripService.completeTrip(request.authUser!.sub, params.data.tripId);
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/cancel — Rider cancel or Driver pre-arrival auto-redispatch */
  app.post(
    "/v1/trips/:tripId/cancel",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = cancelTripBodySchema.safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid cancel request." } });
      }
      try {
        const result = await tripService.cancelTrip(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          body.data.reason
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/sos — Emergency SOS panic button */
  app.post(
    "/v1/trips/:tripId/sos",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = sosBodySchema.safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid SOS payload." } });
      }
      try {
        const result = await tripService.triggerSosIncident(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          body.data
        );
        return reply.code(201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** GET /v1/trips/:tripId/messages — Fetch in-trip masked chat history */
  app.get(
    "/v1/trips/:tripId/messages",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        const result = await tripService.getTripMessages(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/messages — Send in-trip chat message (persisted + live Socket.IO push) */
  app.post(
    "/v1/trips/:tripId/messages",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = chatMessageBodySchema.safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid chat message." } });
      }
      try {
        const result = await tripService.sendTripMessage(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          body.data.body
        );
        return reply.code(201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/call-token — Issues trip-scoped private VoIP credentials (Agora RTC / WebRTC) */
  app.post(
    "/v1/trips/:tripId/call-token",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        await tripService.assertTripCallParticipant(request.authUser!.sub, params.data.tripId);
        const tokenPayload = issueTripVoiceCallToken({
          env: env ?? ({ AGORA_APP_ID: process.env.AGORA_APP_ID, AGORA_APP_CERTIFICATE: process.env.AGORA_APP_CERTIFICATE } as AppEnv),
          tripId: params.data.tripId,
          userId: request.authUser!.sub
        });
        return reply.code(200).send(tokenPayload);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/call-log — Log outgoing/incoming/missed call event in chat timeline */
  app.post(
    "/v1/trips/:tripId/call-log",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = z
        .object({
          kind: z.enum(["CALL_OUTGOING", "CALL_INCOMING", "CALL_MISSED"]),
          label: z.string().max(120).optional()
        })
        .safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid call log payload." } });
      }
      try {
        const result = await tripService.logTripCallEvent(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          body.data.kind,
          body.data.label
        );
        return reply.code(201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** DELETE /v1/trips/:tripId/history — Soft-hide trip from rider's personal history */
  app.delete(
    "/v1/trips/:tripId/history",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid tripId." } });
      }
      try {
        const result = await tripService.hideTripFromRiderHistory(
          request.authUser!.sub,
          params.data.tripId
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** GET /v1/drivers/:driverId/trust-profile — Public Driver Trust Profile, KYC verifications & compliments */
  app.get(
    "/v1/drivers/:driverId/trust-profile",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ driverId: z.string().uuid() }).safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid driverId." } });
      }
      try {
        const profile = await tripService.getDriverTrustProfile(params.data.driverId);
        return reply.code(200).send(profile);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/trips/:tripId/rate — Two-way 1–5 star trip rating + feedback tags */
  app.post(
    "/v1/trips/:tripId/rate",
    { preHandler: [guards.requireAuth] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = rateTripBodySchema.safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Invalid rating payload." } });
      }
      try {
        const result = await tripService.rateTrip(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          body.data
        );
        return reply.code(201).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** GET /v1/admin/ops/overview — Admin Command live KPIs, recent/active trips & SOS incidents */
  app.get(
    "/v1/admin/ops/overview",
    { preHandler: [guards.requireRoles("ADMIN", "OPS", "FINANCE")] },
    async (_request, reply) => {
      const overview = await tripService.getAdminOpsOverview();
      return reply.code(200).send(overview);
    }
  );

  /** PATCH /v1/admin/incidents/:incidentId/resolve — Mark an SOS incident resolved with audit log */
  app.patch(
    "/v1/admin/incidents/:incidentId/resolve",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ incidentId: z.string().uuid() }).safeParse(request.params);
      const body = z
        .object({ resolutionNote: z.string().min(3).max(400) })
        .safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Provide a resolution note (min 3 chars)." }
        });
      }
      try {
        const result = await tripService.resolveIncident(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.incidentId,
          body.data.resolutionNote
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );

  /** POST /v1/admin/trips/:tripId/force-cancel — Admin Ops intervention on stuck/disputed trip */
  app.post(
    "/v1/admin/trips/:tripId/force-cancel",
    { preHandler: [guards.requireRoles("ADMIN", "OPS")] },
    async (request, reply) => {
      const params = z.object({ tripId: z.string().uuid() }).safeParse(request.params);
      const body = z
        .object({ reason: z.string().min(3).max(240) })
        .safeParse(request.body ?? {});
      if (!params.success || !body.success) {
        return reply.code(400).send({
          error: { code: "VALIDATION_ERROR", message: "Provide an audit reason (min 3 chars)." }
        });
      }
      try {
        const result = await tripService.cancelTrip(
          request.authUser!.sub,
          request.authUser!.role,
          params.data.tripId,
          `[Admin Ops] ${body.data.reason}`
        );
        return reply.code(200).send(result);
      } catch (err) {
        return handleTripError(reply, err);
      }
    }
  );
}
